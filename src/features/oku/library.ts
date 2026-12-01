import { create } from "zustand";
import { nav, useNav } from "../../app/nav";
import {
  addBook,
  type Book,
  type BookFormat,
  db,
  isQuotaError,
  type Locator,
  loadSections,
  type RemovedBook,
  readBookContent,
  removeBook,
  replaceBookContent,
  restoreBook,
  saveBookWords,
  saveWordList,
  setBookDifficulty,
  setReadingState,
  undoReplaceBook,
  writeErrorMessage,
} from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import { COMMON } from "../../ui/strings";
import { gutenbergCover } from "./discover";
import type { TxtRequest, TxtResponse } from "./import/txtWorker";
import { fileNameOf, linkFrom } from "./link";
import { blockText, ImportError, type ImportErrorCode, type ImportedBook } from "./model";
import { reattach } from "./reattach";
import { fold, isFinished } from "./shelf";
import { LIBRARY } from "./strings";

export const ACCEPT = [
  ".epub,.pdf,.txt,.html,.htm,.xhtml,.md,.markdown,.fb2,.docx,.mobi,.azw3,.azw,.prc",
  "application/epub+zip,application/pdf,text/plain,text/html,text/markdown,application/x-mobipocket-ebook",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
].join(",");

export function importErrorMessage(error: unknown): string {
  if (isQuotaError(error)) return writeErrorMessage(error);
  const t = tOf(LIBRARY);
  if (!(error instanceof ImportError)) return t.importFailed;
  return t.importErrors[error.code] ?? t.importFailed;
}

const isZip = (bytes: Uint8Array) => bytes[0] === 0x50 && bytes[1] === 0x4b;
const isPdf = (bytes: Uint8Array) => new TextDecoder().decode(bytes.subarray(0, 5)) === "%PDF-";

export interface ParsedFile {
  book: ImportedBook;
  format: BookFormat;

  file?: File;
}

export async function parseFile(file: File, onProgress: (done: number, total: number) => void): Promise<ParsedFile> {
  const name = file.name.toLowerCase();
  const bytes = new Uint8Array(await file.arrayBuffer());
  let book: ImportedBook;
  let format: BookFormat;
  const has = (...ends: string[]) => ends.some((end) => name.endsWith(end));
  const isMobi = bytes.length > 68 && new TextDecoder("latin1").decode(bytes.subarray(60, 68)) === "BOOKMOBI";
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 512)).toLowerCase();
  if (has(".docx")) {
    const { importDocx } = await import("./import/docx");
    book = await importDocx(bytes, file.name);
    format = "docx";
  } else if (isMobi || has(".mobi", ".azw3", ".azw", ".prc")) {
    const { importMobi } = await import("./import/mobi");
    book = await importMobi(bytes, file.name);
    format = "mobi";
  } else if (has(".fb2") || head.includes("<fictionbook")) {
    const { importFb2 } = await import("./import/fb2");
    book = await importFb2(bytes, file.name);
    format = "fb2";
  } else if (has(".html", ".htm", ".xhtml") || file.type === "text/html" || /^\s*(<!doctype html|<html)/.test(head)) {
    const { importHtmlFile } = await import("./import/htmlFile");
    book = await importHtmlFile(bytes, file.name);
    format = "html";
  } else if (has(".md", ".markdown") || file.type === "text/markdown") {
    const { importMarkdown } = await import("./import/htmlFile");
    book = await importMarkdown(bytes, file.name);
    format = "md";
  } else if (name.endsWith(".epub") || isZip(bytes)) {
    const { importEpub } = await import("./import/epub");
    book = await importEpub(bytes, onProgress);
    format = "epub";
  } else if (name.endsWith(".pdf") || isPdf(bytes)) {
    const { importPdf } = await import("./import/pdf").catch(() => {
      throw new ImportError(navigator.onLine ? "corrupt" : "pdf-offline");
    });
    book = await importPdf(bytes, file.name, onProgress);
    format = "pdf";
  } else if (name.endsWith(".txt") || name.endsWith(".text") || file.type.startsWith("text/")) {
    book = await importTxtInWorker(bytes, file.name);
    format = "txt";
  } else {
    throw new ImportError("unsupported");
  }
  return { book, format, file };
}

export const saveParsed = ({ book, format, file }: ParsedFile) => addBook(book, format, file);

const REFUSED_MIN_TEXT = 2000;

const PAGE_ERRORS = new Set<string>([
  "invalid-url",
  "blocked",
  "not-found",
  "refused",
  "upstream",
  "timeout",
  "too-large",
  "rate-limited",
  "type",
]);

export async function fetchThroughServer(url: string, signal?: AbortSignal): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api/page?url=${encodeURIComponent(url)}`, signal ? { signal } : undefined);
  } catch {
    throw new ImportError(navigator.onLine ? "upstream" : "offline");
  }
  if (response.ok) return response;
  const body: unknown = await response.json().catch(() => undefined);
  const code = body && typeof body === "object" && "error" in body ? String(body.error) : "";
  throw new ImportError(PAGE_ERRORS.has(code) ? (code as ImportErrorCode) : "upstream");
}

export async function parseLink(link: string, onProgress: (done: number, total: number) => void): Promise<ParsedFile> {
  const url = linkFrom(link);
  if (!url) throw new ImportError("invalid-url");
  const response = await fetchThroughServer(url);
  const type = response.headers.get("content-type") ?? "";
  const source = response.headers.get("x-final-url") ?? url;

  const bytes = new Uint8Array(
    await response.arrayBuffer().catch(() => {
      throw new ImportError("upstream");
    }),
  );
  if (/html|xhtml/i.test(type) && !isPdf(bytes) && !isZip(bytes)) {
    const refused = Number(response.headers.get("x-upstream-status") ?? 200) >= 400;
    return { book: await readArticle({ bytes, type }, source, refused), format: "article" };
  }
  const name = fileNameOf(source);
  const parsed = await parseFile(new File([bytes], name, { type: type.split(";")[0] ?? "" }), onProgress);
  const cover = parsed.book.cover ?? (await coverFor(source));
  return { ...parsed, book: { ...parsed.book, source, ...(cover && { cover }) } };
}

const SHORT_ARTICLE = 1500;

const archived = (url: string) => `https://web.archive.org/web/2id_/${url}`;

async function readArticle(page: { bytes: Uint8Array; type: string }, url: string, refused: boolean) {
  const { articleSignals, decodeHtml, importArticle } = await import("./import/article");
  const image = async (src: string) => {
    if (src.startsWith("data:image/")) return (await fetch(src)).blob();
    const blob = await (await fetchThroughServer(src)).blob();
    return blob.type.startsWith("image/") ? blob : undefined;
  };
  const html = decodeHtml(page.bytes, page.type);
  const lengthOf = (book: ImportedBook) =>
    book.sections.reduce((n, s) => n + s.blocks.reduce((m, b) => m + blockText(b).length, 0), 0);
  const attempt = async (read: () => Promise<ImportedBook>) => {
    try {
      const book = await read();
      return { book, length: lengthOf(book) };
    } catch {
      return undefined;
    }
  };
  let best = await attempt(() => importArticle(html, url, image));
  if (best && refused && best.length < REFUSED_MIN_TEXT) best = undefined;
  const isGood = () => best !== undefined && best.length >= SHORT_ARTICLE;
  const signals = articleSignals(html, url);
  const better = (next: typeof best) => {
    if (next && next.length > (best?.length ?? 0) * 1.2) best = next;
  };

  if ((!isGood() || signals.isPaywalled) && signals.amp) {
    const amp = signals.amp;
    better(
      await attempt(async () => {
        const response = await fetchThroughServer(amp);
        const bytes = new Uint8Array(await response.arrayBuffer());
        return importArticle(decodeHtml(bytes, response.headers.get("content-type") ?? ""), url, image);
      }),
    );
  }
  if (!isGood() || signals.isPaywalled) {
    better(
      await attempt(async () => {
        const response = await fetchThroughServer(archived(url));
        if (Number(response.headers.get("x-upstream-status") ?? 200) >= 400) throw new ImportError("refused");
        const bytes = new Uint8Array(await response.arrayBuffer());
        const copy = decodeHtml(bytes, response.headers.get("content-type") ?? "");
        return importArticle(copy, url, image, { note: tOf(LIBRARY).archiveCopy });
      }),
    );
  }
  if (!best) throw new ImportError(refused ? "refused" : "unreadable");
  return best.book;
}

async function coverFor(source: string): Promise<Blob | undefined> {
  const url = gutenbergCover(source) ?? gutenbergCover(linkFrom(source));
  if (!url) return undefined;
  try {
    const blob = await (await fetchThroughServer(url)).blob();
    return blob.type.startsWith("image/") && blob.size > 0 ? blob : undefined;
  } catch {
    return undefined;
  }
}

export async function updateBookFromLink(book: Book): Promise<void> {
  if (!book.source) return;
  try {
    await replaceBook(book, await parseLink(book.source, () => undefined));
  } catch (error) {
    notify(importErrorMessage(error));
  }
}

export async function findDuplicate({
  title,
  author,
}: Pick<ImportedBook, "title" | "author">): Promise<Book | undefined> {
  const key = `${fold(title)}|${fold(author ?? "")}`;
  return (await db.books.toArray()).find((b) => `${fold(b.title)}|${fold(b.author ?? "")}` === key);
}

function importTxtInWorker(bytes: Uint8Array<ArrayBuffer>, fileName: string): Promise<ImportedBook> {
  const worker = new Worker(new URL("./import/txtWorker.ts", import.meta.url), { type: "module" });
  return new Promise<ImportedBook>((resolve, reject) => {
    worker.onmessage = (e: MessageEvent<TxtResponse>) => {
      if (e.data.ok) resolve(e.data.book);
      else reject(new ImportError(e.data.code));
    };
    worker.onerror = () => reject(new ImportError("corrupt"));
    worker.postMessage({ bytes, fileName } satisfies TxtRequest, [bytes.buffer]);
  }).finally(() => worker.terminate());
}

export async function replaceBook(book: Book, parsed: ParsedFile): Promise<void> {
  try {
    const { sections, annotations } = await readBookContent(book.id);
    const moved = reattach(
      annotations,
      { locator: book.locator, progress: book.progress },
      { sectionChars: book.sectionChars, sections },
      {
        sectionChars: parsed.book.sections.map((s) => s.blocks.reduce((n, b) => n + blockText(b).length, 0)),
        sections: parsed.book.sections.map((s) => s.blocks),
      },
    );
    const before = await replaceBookContent(
      book.id,
      { book: parsed.book, format: parsed.format, file: parsed.file },
      moved,
    );
    if (!before) {
      notify(tOf(LIBRARY).bookGone);
      return;
    }
    notify(tOf(LIBRARY).bookUpdated(moved.orphans), {
      label: tOf(COMMON).undo,
      onAction: () => void undoReplaceBook(before).catch((error) => notify(writeErrorMessage(error))),
    });
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function updateBookFromFile(book: Book, file: File): Promise<void> {
  try {
    const parsed = await parseFile(file, () => undefined);
    await replaceBook(book, parsed);
  } catch (error) {
    notify(importErrorMessage(error));
  }
}

export async function saveWordsToList(bookId: number, title: string): Promise<void> {
  try {
    const { listId, added } = await saveBookWords(bookId, title);
    const message = added > 0 ? tOf(LIBRARY).wordsSaved(added, title) : tOf(LIBRARY).allInList;
    notify(message, {
      label: tOf(LIBRARY).openList,
      onAction: () => {
        nav.switchTab("listeler");
        nav.push("liste", String(listId));
      },
    });
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function studyBookWords(bookId: number, title: string): Promise<void> {
  try {
    const { listId } = await saveBookWords(bookId, title);
    nav.switchTab("listeler");
    nav.push("liste", String(listId));
    nav.push("calis", String(listId));
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function measureBook(book: Book): Promise<void> {
  try {
    const [{ loadFuzzy }, { frequenciesFrom, WordCounter }, { yieldToMain }] = await Promise.all([
      import("../sozluk/dictionary"),
      import("./difficulty"),
      import("./model"),
    ]);
    const frequencies = frequenciesFrom(await loadFuzzy());
    const counter = new WordCounter();
    for (let i = 0; i < book.sectionCount; i += 4) {
      const indexes = Array.from({ length: Math.min(4, book.sectionCount - i) }, (_, k) => i + k);
      for (const section of await loadSections(book.id, indexes)) {
        for (const block of section?.blocks ?? []) counter.add(blockText(block));
      }
      await yieldToMain();
    }
    await setBookDifficulty(book.id, counter.measure(frequencies) ?? null);
  } catch {}
}

export async function saveHardWords(title: string, words: string[]): Promise<void> {
  const name = tOf(LIBRARY).hardWordsList(title);
  try {
    const { listId, added } = await saveWordList(name, words);
    const message = added > 0 ? tOf(LIBRARY).wordsSaved(added, name) : tOf(LIBRARY).allInList;
    notify(message, {
      label: tOf(LIBRARY).openList,
      onAction: () => {
        nav.switchTab("listeler");
        nav.push("liste", String(listId));
      },
    });
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function toggleFinished(book: Book): Promise<void> {
  const { id, progress, locator } = book;
  const finished = isFinished(book);
  try {
    await (finished ? setReadingState(id, 0, undefined) : setReadingState(id, 1, locator));
    notify(finished ? tOf(LIBRARY).markedUnread : tOf(LIBRARY).markedFinished, {
      label: tOf(COMMON).undo,
      onAction: () => void setReadingState(id, progress, locator).catch((error) => notify(writeErrorMessage(error))),
    });
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function setFinishedMany(books: Book[], finished: boolean): Promise<void> {
  try {
    for (const { id, locator } of books)
      await (finished ? setReadingState(id, 1, locator) : setReadingState(id, 0, undefined));
    notify(finished ? tOf(LIBRARY).markedFinished : tOf(LIBRARY).markedUnread, {
      label: tOf(COMMON).undo,
      onAction: () =>
        void (async () => {
          for (const { id, progress, locator } of books) await setReadingState(id, progress, locator);
        })().catch((error) => notify(writeErrorMessage(error))),
    });
  } catch (error) {
    notify(writeErrorMessage(error));
  }
}

export async function removeBooksWithUndo(ids: number[]): Promise<void> {
  const removed: RemovedBook[] = [];
  for (const id of ids) {
    const book = await removeBook(id).catch(() => undefined);
    if (book) removed.push(book);
  }
  if (removed.length === 0) {
    notify(tOf(LIBRARY).deleteFailed);
    return;
  }
  const failed = ids.length - removed.length;
  notify(tOf(LIBRARY).booksDeleted(removed.length, failed), {
    label: tOf(COMMON).undo,
    onAction: () =>
      void (async () => {
        for (const book of removed) await restoreBook(book);
      })().catch((error) => notify(writeErrorMessage(error))),
  });
}

export async function removeBookWithUndo(id: number): Promise<boolean> {
  const removed = await removeBook(id).catch(() => undefined);
  if (!removed) {
    notify(tOf(LIBRARY).deleteFailed);
    return false;
  }
  notify(tOf(LIBRARY).booksDeleted(1, 0), {
    label: tOf(COMMON).undo,
    onAction: () => void restoreBook(removed).catch((error) => notify(writeErrorMessage(error))),
  });
  return true;
}

export interface ReaderTarget {
  id: number;
  bookId: number;
  locator: Locator;

  message: string;

  markWord?: boolean;
}

export const useReaderTarget = create<{ target?: ReaderTarget }>(() => ({}));

export function openBookAt(target: Omit<ReaderTarget, "id">): void {
  useReaderTarget.setState({ target: { ...target, id: Date.now() } });
  if (useNav.getState().tab !== "oku") nav.switchTab("oku");
  nav.push("kitap", String(target.bookId));
}
