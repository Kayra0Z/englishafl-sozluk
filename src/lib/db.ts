import Dexie, { type EntityTable, type Table } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { positionAt } from "../features/listeler/entries";
import type { Difficulty } from "../features/oku/difficulty";
import type { Block, ImportedBook, Section, TocEntry } from "../features/oku/model";
import { tOf } from "./i18n";
import { BOOT_SPACE } from "./modes";
import type { Space } from "./settings";
import { LIB } from "./strings";

function sectionLength(section: Section): number {
  let count = 0;
  for (const block of section.blocks) {
    if (block.type === "preformatted") count += block.text.length;
    else if (block.type === "table") {
      count += block.rows
        .map((row) => row.map((cell) => cell.map((r) => r.text).join("")).join("\t"))
        .join("\n").length;
    } else if (block.type !== "image" && block.type !== "rule") {
      for (const run of block.runs) count += run.text.length;
    }
  }
  return count;
}

export const SAVED_LIST_ID = 1;

export type ListKind = "saved" | "user" | "imported";
export type ListSort = "added" | "alpha" | "frequency" | "difficulty" | "studied" | "manual";

export interface WordList {
  id: number;
  kind: ListKind;
  name: string;

  position: number;
  sort: ListSort;

  source?: { url: string; version: string };
  createdAt: number;
  updatedAt: number;
}

export interface Locator {
  section: number;
  block: number;
  offset: number;
}

export interface ListEntry {
  id: number;
  listId: number;
  word: string;
  addedAt: number;

  position: number;
  note?: string;

  context?: { sentence: string; bookId?: number; locator?: Locator; meaning?: string };
}

export interface Card {
  id: number;
  word: string;
  due: number;

  state: 0 | 1 | 2 | 3;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  lastReview?: number;

  scheduledDays?: number;
  learningSteps?: number;
  elapsedDays?: number;
}

export interface Review {
  id: number;
  cardId: number;
  at: number;

  rating: 1 | 2 | 3 | 4;

  state?: Card["state"];
  due?: number;
  stability?: number;
  difficulty?: number;
  scheduledDays?: number;
  learningSteps?: number;
  elapsedDays?: number;
  lastElapsedDays?: number;
}

export interface HistoryItem {
  word: string;
  at: number;

  count?: number;
}

export interface Lookup {
  id: number;
  word: string;
  at: number;
  bookId?: number;
  sentence?: string;
  locator?: Locator;
}

export type BookFormat = "txt" | "paste" | "epub" | "pdf" | "article" | "html" | "md" | "fb2" | "docx" | "mobi";

export interface Book {
  id: number;
  title: string;
  author?: string;
  format: BookFormat;
  lang?: string;
  toc: TocEntry[];
  cover?: Blob;

  locator?: Locator;

  progress: number;
  charCount: number;
  sectionCount: number;

  sectionChars: number[];
  addedAt: number;
  openedAt: number;

  source?: string;

  difficulty?: Difficulty | null;

  collections?: string[];

  pageCounts?: { key: string; counts: number[] };
}

export interface BookSection {
  bookId: number;
  index: number;
  title?: string;
  blocks: Block[];
}

export interface BookFile {
  bookId: number;
  file: Blob;
}

export interface Annotation {
  id: number;
  bookId: number;
  section: number;
  kind: "highlight" | "note" | "bookmark";
  anchor: { start: Locator; end: Locator };
  quote: string;
  note?: string;
  color?: string;
  createdAt: number;

  orphan?: true;
}

class UserDatabase extends Dexie {
  lists!: EntityTable<WordList, "id">;
  entries!: EntityTable<ListEntry, "id">;
  cards!: EntityTable<Card, "id">;
  reviews!: EntityTable<Review, "id">;
  history!: EntityTable<HistoryItem, "word">;
  lookups!: EntityTable<Lookup, "id">;
  books!: EntityTable<Book, "id">;
  sections!: Table<BookSection, [number, number]>;
  bookFiles!: EntityTable<BookFile, "bookId">;
  annotations!: EntityTable<Annotation, "id">;

  constructor(name: string) {
    super(name);
    this.version(1).stores({
      lists: "++id, updatedAt",
      entries: "++id, &[listId+word], listId, word, addedAt",
      history: "word, at",
    });

    this.version(2)
      .stores({
        lists: "++id, kind, position",
        entries: "++id, &[listId+word], [listId+addedAt], [listId+position], word",
        cards: "++id, &word, due, state",
        reviews: "++id, cardId, at",
        history: "word, at",
        lookups: "++id, [bookId+at], word, at",
        books: "++id, openedAt",
        sections: "[bookId+index]",
        bookFiles: "bookId",
        annotations: "++id, [bookId+section], kind",
      })
      .upgrade(async (tx) => {
        await tx
          .table("lists")
          .toCollection()
          .modify((list: WordList & { builtIn?: 1 }) => {
            list.kind = list.builtIn === 1 ? "saved" : "user";
            list.position = list.kind === "saved" ? 0 : list.createdAt;
            list.sort = "added";
            delete list.builtIn;
          });
        await tx
          .table("entries")
          .toCollection()
          .modify((entry: ListEntry) => {
            entry.position = entry.addedAt;
          });
      });
    this.on("populate", (tx) => {
      const now = Date.now();
      tx.table("lists").add({
        id: SAVED_LIST_ID,
        kind: "saved",
        name: "Kaydedilenler",
        position: 0,
        sort: "added",
        createdAt: now,
        updatedAt: now,
      } satisfies WordList);
    });
  }
}

export const userDatabaseName = (space: Space) => (space === "en" ? "dilsozluk" : `dilsozluk-${space}`);

export const db = new UserDatabase(userDatabaseName(BOOT_SPACE));

class CacheDatabase extends Dexie {
  definitions!: EntityTable<{ word: string; at: number; entry: unknown }, "word">;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ definitions: "word, at" });
  }
}

const cacheDb = new CacheDatabase(BOOT_SPACE === "en" ? "dilsozluk-cache" : `dilsozluk-cache-${BOOT_SPACE}`);

export async function getCached<T>(word: string): Promise<{ entry: T | null; at: number } | undefined> {
  const row = await cacheDb.definitions.get(word).catch(() => undefined);
  return row && { entry: row.entry as T | null, at: row.at };
}

export async function putCached(word: string, entry: unknown): Promise<void> {
  await cacheDb.definitions.put({ word, at: Date.now(), entry }).catch(() => undefined);
}

export interface StorageBreakdown {
  lists: number;
  words: number;
  books: number;
  originalFilesCount: number;
  originalFilesBytes: number;
  cacheCount: number;
}

export async function storageBreakdown(): Promise<StorageBreakdown> {
  const [lists, words, books, files, cacheCount] = await Promise.all([
    db.lists.count(),
    db.entries.count(),
    db.books.count(),
    db.bookFiles.toArray(),
    cacheDb.definitions.count().catch(() => 0),
  ]);
  const originalFilesBytes = files.reduce((sum, f) => sum + (f.file?.size ?? 0), 0);
  return { lists, words, books, originalFilesCount: files.length, originalFilesBytes, cacheCount };
}

export async function clearAllOriginalFiles(): Promise<number> {
  const count = await db.bookFiles.count();
  await db.bookFiles.clear();
  return count;
}

export async function clearDisposableCache(): Promise<void> {
  await cacheDb.definitions.clear().catch(() => undefined);
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export interface StorageInfo {
  usage: number;
  quota: number;
  isPersisted: boolean;
}

export async function storageInfo(): Promise<StorageInfo | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const [{ usage = 0, quota = 0 }, isPersisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted?.() ?? false,
    ]);
    return { usage, quota, isPersisted };
  } catch {
    return null;
  }
}

export const isQuotaError = (error: unknown): boolean =>
  error instanceof Error &&
  (error.name === "QuotaExceededError" ||
    ("inner" in error && error.inner instanceof Error && error.inner.name === "QuotaExceededError"));

export function writeErrorMessage(error: unknown): string {
  return isQuotaError(error) ? tOf(LIB).storageFull : tOf(LIB).saveFailed;
}

const HISTORY_LIMIT = 200;

const RECOUNT_AFTER = 6 * 3_600_000;

export async function recordLookup(word: string): Promise<void> {
  await db.transaction("rw", db.history, async () => {
    const previous = await db.history.get(word);
    const now = Date.now();
    const before = previous ? (previous.count ?? 1) : 0;
    const isSameSitting = previous !== undefined && now - previous.at < RECOUNT_AFTER;
    await db.history.put({ word, at: now, count: before + (isSameSitting ? 0 : 1) });
  });
  await trimHistory();
}

export async function setContextMeaning(word: string, sentence: string, meaning: string): Promise<void> {
  await db.entries
    .where("word")
    .equals(word)
    .modify((entry) => {
      if (entry.context?.sentence === sentence) entry.context.meaning = meaning;
    });
}

export async function addWordsToList(
  listId: number,
  words: readonly { word: string; note?: string }[],
): Promise<number> {
  const added = await db.transaction("rw", db.entries, db.lists, async () => {
    const now = Date.now();
    const have = new Set((await db.entries.where("listId").equals(listId).toArray()).map((e) => e.word));
    const rows = words
      .filter(({ word }) => !have.has(word))
      .map(
        ({ word, note }, i) =>
          ({ listId, word, addedAt: now + i, position: now + i, ...(note && { note }) }) as ListEntry,
      );
    for (let i = 0; i < rows.length; i += CHUNK) await db.entries.bulkAdd(rows.slice(i, i + CHUNK));
    await db.lists.update(listId, { updatedAt: now });
    return rows.length;
  });
  if (added > 0) void requestPersistence();
  return added;
}

export async function setWordNote(word: string, note: string): Promise<void> {
  const text = note.trim();
  await db.entries
    .where("word")
    .equals(word)
    .modify((entry) => {
      if (text) entry.note = text;
      else delete entry.note;
    });
}

async function trimHistory() {
  const count = await db.history.count();
  if (count <= HISTORY_LIMIT) return;
  const oldest = await db.history
    .orderBy("at")
    .limit(count - HISTORY_LIMIT)
    .primaryKeys();
  await db.history.bulkDelete(oldest);
}

export async function removeFromHistory(word?: string): Promise<HistoryItem[]> {
  return db.transaction("rw", db.history, async () => {
    const removed = word ? await db.history.where("word").equals(word).toArray() : await db.history.toArray();
    if (word) await db.history.delete(word);
    else await db.history.clear();
    return removed;
  });
}

export const restoreHistory = (items: HistoryItem[]) => db.history.bulkPut(items);

export type WordContext = NonNullable<ListEntry["context"]>;

export async function toggleInList(listId: number, word: string, context?: WordContext): Promise<boolean> {
  const added = await db.transaction("rw", db.entries, db.lists, async () => {
    const existing = await db.entries.where({ listId, word }).first();
    const now = Date.now();
    if (existing) await db.entries.delete(existing.id);
    else {
      const note = (await db.entries.where("word").equals(word).toArray()).find((e) => e.note)?.note;
      await db.entries.add({
        listId,
        word,
        addedAt: now,
        position: now,
        ...(context && { context }),
        ...(note && { note }),
      } as ListEntry);
    }
    await db.lists.update(listId, { updatedAt: now });
    return !existing;
  });
  if (added) void requestPersistence();
  return added;
}

export async function createList(name: string): Promise<number> {
  const now = Date.now();
  const id = await db.lists.add({
    kind: "user",
    name: name.trim(),
    position: now,
    sort: "added",
    createdAt: now,
    updatedAt: now,
  } as WordList);
  void requestPersistence();
  return id;
}

export async function importReadyList(
  source: { url: string; version: string },
  name: string,
  words: readonly string[],
): Promise<{ listId: number; added: number; isNew: boolean }> {
  const result = await db.transaction("rw", [db.lists, db.entries], async () => {
    const now = Date.now();
    const existing = await db.lists.filter((l) => l.kind === "imported" && l.source?.url === source.url).first();
    const listId =
      existing?.id ??
      (await db.lists.add({
        kind: "imported",
        name,
        position: now,
        sort: "added",
        source,
        createdAt: now,
        updatedAt: now,
      } as WordList));
    const have = new Set((await db.entries.where("listId").equals(listId).toArray()).map((e) => e.word));
    const rows = words
      .filter((word) => !have.has(word))
      .map((word, i) => ({ listId, word, addedAt: now + i, position: now + i }) as ListEntry);
    for (let i = 0; i < rows.length; i += CHUNK) await db.entries.bulkAdd(rows.slice(i, i + CHUNK));
    await db.lists.update(listId, { source, updatedAt: now });
    return { listId, added: rows.length, isNew: !existing };
  });
  void requestPersistence();
  return result;
}

export const countEntries = (listId: number) => db.entries.where("listId").equals(listId).count();

const touchList = (listId: number) => db.lists.update(listId, { updatedAt: Date.now() });

export const renameList = (listId: number, name: string) =>
  db.lists.update(listId, { name: name.trim(), updatedAt: Date.now() });

export const setListSort = (listId: number, sort: ListSort) => db.lists.update(listId, { sort });

export interface RemovedList {
  list: WordList;
  entries: ListEntry[];
}

export async function removeList(listId: number): Promise<RemovedList | undefined> {
  if (listId === SAVED_LIST_ID) return undefined;
  return db.transaction("rw", db.lists, db.entries, async () => {
    const list = await db.lists.get(listId);
    if (!list) return undefined;
    const entries = await db.entries.where("listId").equals(listId).toArray();
    await db.entries.bulkDelete(entries.map((e) => e.id));
    await db.lists.delete(listId);
    return { list, entries };
  });
}

export async function restoreList({ list, entries }: RemovedList): Promise<void> {
  await db.transaction("rw", db.lists, db.entries, async () => {
    await db.lists.put(list);
    for (let i = 0; i < entries.length; i += CHUNK) await db.entries.bulkPut(entries.slice(i, i + CHUNK));
  });
}

export async function removeEntries(ids: number[]): Promise<ListEntry[]> {
  return db.transaction("rw", db.entries, db.lists, async () => {
    const rows = (await db.entries.bulkGet(ids)).filter((e) => e !== undefined);
    await db.entries.bulkDelete(rows.map((e) => e.id));
    for (const listId of new Set(rows.map((e) => e.listId))) await touchList(listId);
    return rows;
  });
}

export async function restoreEntries(rows: ListEntry[]): Promise<void> {
  await db.transaction("rw", db.entries, db.lists, async () => {
    for (let i = 0; i < rows.length; i += CHUNK) await db.entries.bulkPut(rows.slice(i, i + CHUNK));
    for (const listId of new Set(rows.map((e) => e.listId))) await touchList(listId);
  });
}

export interface CopiedEntries {
  added: ListEntry[];

  removed: ListEntry[];

  skipped: number;
}

export async function copyEntries(ids: number[], targetId: number, move: boolean): Promise<CopiedEntries> {
  return db.transaction("rw", db.entries, db.lists, async () => {
    const rows = (await db.entries.bulkGet(ids)).filter((e) => e !== undefined);
    const have = new Set((await db.entries.where("listId").equals(targetId).toArray()).map((e) => e.word));
    const now = Date.now();
    const fresh = rows
      .filter((e) => e.listId !== targetId && !have.has(e.word))
      .map(({ id: _, ...e }, i) => ({ ...e, listId: targetId, addedAt: now + i, position: now + i }) as ListEntry);
    const keys = await db.entries.bulkAdd(fresh, { allKeys: true });
    const added = fresh.map((e, i) => ({ ...e, id: keys[i] ?? 0 }));
    const removed = move ? rows.filter((e) => e.listId !== targetId) : [];
    await db.entries.bulkDelete(removed.map((e) => e.id));
    for (const listId of new Set([targetId, ...removed.map((e) => e.listId)])) await touchList(listId);
    return { added, removed, skipped: rows.length - fresh.length };
  });
}

export async function undoCopy({ added, removed }: CopiedEntries): Promise<void> {
  await db.transaction("rw", db.entries, db.lists, async () => {
    await db.entries.bulkDelete(added.map((e) => e.id));
    await db.entries.bulkPut(removed);
    for (const listId of new Set([...added, ...removed].map((e) => e.listId))) await touchList(listId);
  });
}

export async function moveList(id: number, index: number): Promise<void> {
  await db.transaction("rw", db.lists, async () => {
    const others = (await db.lists.orderBy("position").toArray()).filter((l) => l.id !== id);
    const at = Math.min(Math.max(index, 0), others.length);
    const position = positionAt(
      others.map((l) => l.position),
      at,
    );
    if (position !== null) {
      await db.lists.update(id, { position });
      return;
    }
    const order = [...others.slice(0, at).map((l) => l.id), id, ...others.slice(at).map((l) => l.id)];
    await db.lists.bulkUpdate(order.map((key, i) => ({ key, changes: { position: i } })));
  });
}

export async function moveEntry(listId: number, id: number, index: number): Promise<void> {
  await db.transaction("rw", db.entries, async () => {
    const others = (
      await db.entries.where("[listId+position]").between([listId, Dexie.minKey], [listId, Dexie.maxKey]).toArray()
    ).filter((e) => e.id !== id);
    const at = Math.min(Math.max(index, 0), others.length);
    const position = positionAt(
      others.map((e) => e.position),
      at,
    );
    if (position !== null) {
      await db.entries.update(id, { position });
      return;
    }
    const order = [...others.slice(0, at).map((e) => e.id), id, ...others.slice(at).map((e) => e.id)];
    await db.entries.bulkUpdate(order.map((key, i) => ({ key, changes: { position: i } })));
  });
}

export interface SavedReview {
  cardId: number;
  reviewId: number;

  before?: Card;
}

export async function saveReview(card: Omit<Card, "id">, review: Omit<Review, "id" | "cardId">): Promise<SavedReview> {
  const saved = await db.transaction("rw", db.cards, db.reviews, async () => {
    const before = await db.cards.where("word").equals(card.word).first();
    const cardId = before ? before.id : await db.cards.add(card as Card);
    if (before) await db.cards.put({ ...card, id: before.id });
    const reviewId = await db.reviews.add({ ...review, cardId } as Review);
    return { cardId, reviewId, ...(before && { before }) };
  });
  void requestPersistence();
  return saved;
}

export async function undoReview({ cardId, reviewId, before }: SavedReview): Promise<void> {
  await db.transaction("rw", db.cards, db.reviews, async () => {
    await db.reviews.delete(reviewId);
    if (before) await db.cards.put(before);
    else await db.cards.delete(cardId);
  });
}

export const useReviewCount = () => useLiveQuery(() => db.reviews.count());

export const useReviewsSince = (since: number) =>
  useLiveQuery(() => db.reviews.where("at").aboveOrEqual(since).toArray(), [since]);

export const useDueCount = (until: number) =>
  useLiveQuery(async () => {
    const due = await db.cards.where("due").below(until).toArray();
    const words = due.filter((c) => c.state !== 0).map((c) => c.word);
    if (words.length === 0) return 0;
    const listed = new Set((await db.entries.where("word").anyOf(words).toArray()).map((e) => e.word));
    return listed.size;
  }, [until]);

const CHUNK = 500;

const bookRange = (bookId: number): [unknown[], unknown[]] => [
  [bookId, Dexie.minKey],
  [bookId, Dexie.maxKey],
];

export async function addBook(book: ImportedBook, format: BookFormat, file?: Blob): Promise<number> {
  const now = Date.now();
  const id = await db.transaction("rw", [db.books, db.sections, db.bookFiles], async () => {
    const id = await db.books.add({
      title: book.title,
      author: book.author,
      format,
      lang: book.lang,
      toc: book.toc,
      cover: book.cover,
      progress: 0,
      charCount: book.charCount,
      sectionCount: book.sections.length,
      sectionChars: book.sections.map(sectionLength),
      addedAt: now,
      openedAt: now,
      source: book.source,
    } as Book);
    const rows = book.sections.map((section, index) => ({ bookId: id, index, ...section }));
    for (let i = 0; i < rows.length; i += CHUNK) await db.sections.bulkAdd(rows.slice(i, i + CHUNK));
    if (file) await db.bookFiles.put({ bookId: id, file });
    return id;
  });
  void requestPersistence();
  return id;
}

export interface RemovedBook {
  book: Book;
  sections: BookSection[];
  file?: BookFile;
  annotations: Annotation[];
  lookups: Lookup[];
}

const BOOK_TABLES = () => [db.books, db.sections, db.bookFiles, db.annotations, db.lookups];

export async function removeBook(id: number): Promise<RemovedBook | undefined> {
  warmed.clear();
  return db.transaction("rw", BOOK_TABLES(), async () => {
    const book = await db.books.get(id);
    if (!book) return undefined;
    const sections = db.sections.where("[bookId+index]").between(...bookRange(id));
    const annotations = db.annotations.where("[bookId+section]").between(...bookRange(id));
    const lookups = bookLookups(id);
    const removed = {
      book,
      sections: await sections.toArray(),
      file: await db.bookFiles.get(id),
      annotations: await annotations.toArray(),
      lookups: await lookups.toArray(),
    };
    await Promise.all([
      sections.delete(),
      annotations.delete(),
      lookups.delete(),
      db.bookFiles.delete(id),
      db.books.delete(id),
    ]);
    return removed;
  });
}

export async function restoreBook({ book, sections, file, annotations, lookups }: RemovedBook): Promise<void> {
  await db.transaction("rw", BOOK_TABLES(), async () => {
    await db.books.put(book);
    for (let i = 0; i < sections.length; i += CHUNK) await db.sections.bulkPut(sections.slice(i, i + CHUNK));
    if (file) await db.bookFiles.put(file);
    await db.annotations.bulkPut(annotations);
    await db.lookups.bulkPut(lookups);
  });
}

export async function readBookContent(id: number): Promise<{ sections: Block[][]; annotations: Annotation[] }> {
  return db.transaction("r", [db.sections, db.annotations], async () => {
    const rows = await db.sections
      .where("[bookId+index]")
      .between(...bookRange(id))
      .toArray();
    const annotations = await db.annotations
      .where("[bookId+section]")
      .between(...bookRange(id))
      .toArray();
    return { sections: rows.sort((a, b) => a.index - b.index).map((row) => row.blocks), annotations };
  });
}

export async function replaceBookContent(
  id: number,
  next: { book: ImportedBook; format: BookFormat; file?: Blob },
  moved: { annotations: Annotation[]; locator: Locator | undefined; progress: number },
): Promise<RemovedBook | undefined> {
  warmed.clear();
  return db.transaction("rw", BOOK_TABLES(), async () => {
    const book = await db.books.get(id);
    if (!book) return undefined;
    const sections = db.sections.where("[bookId+index]").between(...bookRange(id));
    const before: RemovedBook = {
      book,
      sections: await sections.toArray(),
      file: await db.bookFiles.get(id),
      annotations: await db.annotations
        .where("[bookId+section]")
        .between(...bookRange(id))
        .toArray(),
      lookups: [],
    };
    await sections.delete();
    const rows = next.book.sections.map((section, index) => ({ bookId: id, index, ...section }));
    for (let i = 0; i < rows.length; i += CHUNK) await db.sections.bulkAdd(rows.slice(i, i + CHUNK));
    await db.books.put({
      ...book,
      format: next.format,
      lang: next.book.lang ?? book.lang,
      toc: next.book.toc,
      cover: book.cover ?? next.book.cover,
      charCount: next.book.charCount,
      sectionCount: next.book.sections.length,
      sectionChars: next.book.sections.map(sectionLength),
      locator: moved.locator,
      progress: moved.progress,
      source: next.book.source ?? book.source,
      difficulty: undefined,
      pageCounts: undefined,
    });
    if (next.file) await db.bookFiles.put({ bookId: id, file: next.file });
    for (let i = 0; i < moved.annotations.length; i += CHUNK) {
      await db.annotations.bulkPut(moved.annotations.slice(i, i + CHUNK));
    }
    return before;
  });
}

export async function undoReplaceBook(before: RemovedBook): Promise<void> {
  const id = before.book.id;
  await db.transaction("rw", BOOK_TABLES(), async () => {
    await db.sections
      .where("[bookId+index]")
      .between(...bookRange(id))
      .delete();
    if (!before.file) await db.bookFiles.delete(id);
    await restoreBook(before);
  });
}

export const updateBook = (id: number, changes: Partial<Pick<Book, "title" | "author" | "cover">>) =>
  db.books.update(id, changes);

export const setReadingState = (id: number, progress: number, locator: Locator | undefined) =>
  db.books.update(id, { progress, locator });

export const useBookFileSize = (id: number) =>
  useLiveQuery(async () => (await db.bookFiles.get(id))?.file.size ?? null, [id]);

export async function removeBookFile(id: number): Promise<BookFile | undefined> {
  return db.transaction("rw", db.bookFiles, async () => {
    const row = await db.bookFiles.get(id);
    if (row) await db.bookFiles.delete(id);
    return row;
  });
}

export const restoreBookFile = (row: BookFile) => db.bookFiles.put(row);

export const savePageCounts = (id: number, key: string, counts: number[]) =>
  db.books.update(id, { pageCounts: { key, counts } }).catch(() => undefined);

export const markBookOpened = (id: number) => db.books.update(id, { openedAt: Date.now() });

export const saveReadingPosition = (id: number, locator: Locator, progress: number) =>
  db.books.update(id, { locator, progress });

const warmed = new Map<string, BookSection>();
const WARM_MAX = 9;
const warmKey = (bookId: number, index: number) => `${bookId}:${index}`;

export async function warmSections(bookId: number, indexes: number[]): Promise<void> {
  const missing = indexes.filter((index) => !warmed.has(warmKey(bookId, index)));
  if (missing.length === 0) return;
  const rows = await db.sections.bulkGet(missing.map((index): [number, number] => [bookId, index]));
  for (const row of rows) if (row) warmed.set(warmKey(bookId, row.index), row);
  for (const key of warmed.keys()) {
    if (warmed.size <= WARM_MAX) break;
    warmed.delete(key);
  }
}

export async function loadSections(bookId: number, indexes: number[]): Promise<(BookSection | undefined)[]> {
  const missing = indexes.filter((index) => !warmed.has(warmKey(bookId, index)));
  const rows = missing.length
    ? await db.sections.bulkGet(missing.map((index): [number, number] => [bookId, index]))
    : [];
  const read = new Map(missing.map((index, k) => [index, rows[k]]));
  return indexes.map((index) => {
    const key = warmKey(bookId, index);
    const row = warmed.get(key);
    warmed.delete(key);
    return row ?? read.get(index);
  });
}

const byPlace = (a: Annotation, b: Annotation) =>
  a.anchor.start.section - b.anchor.start.section ||
  a.anchor.start.block - b.anchor.start.block ||
  a.anchor.start.offset - b.anchor.start.offset;

export function useAnnotations(bookId: number): Annotation[] | undefined {
  return useLiveQuery(
    async () =>
      (
        await db.annotations
          .where("[bookId+section]")
          .between(...bookRange(bookId))
          .toArray()
      ).sort(byPlace),
    [bookId],
  );
}

export const useListedWords = (): string[] | undefined =>
  useLiveQuery(async () => (await db.entries.orderBy("word").uniqueKeys()).map(String), []);

export const addAnnotation = (row: Omit<Annotation, "id" | "createdAt">) =>
  db.annotations.add({ ...row, createdAt: Date.now() } as Annotation);

export const updateAnnotation = (id: number, changes: Partial<Pick<Annotation, "color" | "note">>) =>
  db.annotations.update(id, changes);

export const removeAnnotation = (id: number) => db.annotations.delete(id);

export const restoreAnnotation = (row: Annotation) => db.annotations.put(row);

export interface WordReading {
  bookId: number;
  title: string;
  sentence: string;
  locator?: Locator;
}

export function useWordReadings(word: string, limit = 3): WordReading[] | undefined {
  return useLiveQuery(async () => {
    const rows = (await db.lookups.where("word").equals(word).toArray()).sort((a, b) => b.at - a.at);
    const titles = new Map<number, string | undefined>();
    const out: WordReading[] = [];
    for (const { bookId, sentence, locator } of rows) {
      if (bookId === undefined || !sentence || out.some((r) => r.sentence === sentence)) continue;
      if (!titles.has(bookId)) titles.set(bookId, (await db.books.get(bookId))?.title);
      const title = titles.get(bookId);
      if (title) out.push({ bookId, title, sentence, locator });
      if (out.length === limit) break;
    }
    return out;
  }, [word, limit]);
}

export async function recordBookLookup(
  word: string,
  context: { bookId: number; sentence?: string; locator?: Locator },
): Promise<void> {
  await db.lookups.add({ word, at: Date.now(), ...context } as Lookup);
}

export interface BookWord {
  word: string;

  count: number;

  sentence?: string;
  locator?: Locator;
}

const bookLookups = (bookId: number) => db.lookups.where("[bookId+at]").between(...bookRange(bookId));

function wordsOf(lookups: Lookup[]): BookWord[] {
  const words = new Map<string, BookWord>();
  for (const { word, sentence, locator } of lookups) {
    const known = words.get(word);
    if (known) known.count++;
    else words.set(word, { word, count: 1, sentence, locator });
  }
  return [...words.values()];
}

export async function saveBookWords(bookId: number, name: string): Promise<{ listId: number; added: number }> {
  const result = await db.transaction("rw", [db.lists, db.entries, db.lookups], async () => {
    const words = wordsOf(await bookLookups(bookId).toArray());
    const now = Date.now();
    const existing = await db.lists.filter((l) => l.kind === "user" && l.name === name).first();
    const listId =
      existing?.id ??
      (await db.lists.add({
        kind: "user",
        name,
        position: now,
        sort: "added",
        createdAt: now,
        updatedAt: now,
      } as WordList));
    const have = new Set((await db.entries.where("listId").equals(listId).toArray()).map((e) => e.word));
    const rows = words
      .filter((w) => !have.has(w.word))
      .map(
        ({ word, sentence, locator }, i) =>
          ({
            listId,
            word,
            addedAt: now + i,
            position: now + i,
            ...(sentence && { context: { sentence, bookId, locator } }),
          }) as ListEntry,
      );
    for (let i = 0; i < rows.length; i += CHUNK) await db.entries.bulkAdd(rows.slice(i, i + CHUNK));
    await db.lists.update(listId, { updatedAt: now });
    return { listId, added: rows.length };
  });
  void requestPersistence();
  return result;
}

export interface CollectionsBefore {
  id: number;
  collections?: string[];
}

export async function changeCollections(
  change: (names: string[] | undefined) => string[] | undefined,
  ids?: number[],
): Promise<CollectionsBefore[]> {
  return db.transaction("rw", db.books, async () => {
    const books = ids ? (await db.books.bulkGet(ids)).filter((b) => b !== undefined) : await db.books.toArray();
    const before: CollectionsBefore[] = [];
    for (const book of books) {
      const next = change(book.collections);
      if (JSON.stringify(next) === JSON.stringify(book.collections)) continue;
      before.push({ id: book.id, ...(book.collections && { collections: book.collections }) });
      await db.books.update(book.id, { collections: next });
    }
    return before;
  });
}

export async function restoreCollections(before: CollectionsBefore[]): Promise<void> {
  await db.transaction("rw", db.books, async () => {
    for (const { id, collections } of before) await db.books.update(id, { collections });
  });
}

export async function setBookDifficulty(id: number, difficulty: Difficulty | null): Promise<void> {
  await db.books.update(id, { difficulty });
}

export async function saveWordList(name: string, words: string[]): Promise<{ listId: number; added: number }> {
  const result = await db.transaction("rw", [db.lists, db.entries], async () => {
    const now = Date.now();
    const existing = await db.lists.filter((l) => l.kind === "user" && l.name === name).first();
    const listId =
      existing?.id ??
      (await db.lists.add({
        kind: "user",
        name,
        position: now,
        sort: "added",
        createdAt: now,
        updatedAt: now,
      } as WordList));
    const have = new Set((await db.entries.where("listId").equals(listId).toArray()).map((e) => e.word));
    const rows = words
      .filter((word) => !have.has(word))
      .map((word, i) => ({ listId, word, addedAt: now + i, position: now + i }) as ListEntry);
    await db.entries.bulkAdd(rows);
    await db.lists.update(listId, { updatedAt: now });
    return { listId, added: rows.length };
  });
  void requestPersistence();
  return result;
}

export const useHistory = (limit = 8) =>
  useLiveQuery(() => db.history.orderBy("at").reverse().limit(limit).toArray(), [limit]);

export const useEntryCount = () => useLiveQuery(() => db.entries.count());

export interface WordStatus {
  lists: { id: number; name: string }[];
  card?: Card;
  note?: string;

  meaning?: string;

  lookups: number;
}

export const useWordStatus = (word: string) =>
  useLiveQuery(async (): Promise<WordStatus> => {
    const entries = await db.entries.where("word").equals(word).toArray();
    const lists = (await db.lists.bulkGet(entries.map((e) => e.listId))).flatMap((l) =>
      l ? [{ id: l.id, name: l.name }] : [],
    );
    const card = await db.cards.where("word").equals(word).first();
    const searched = await db.history.get(word);
    const read = await db.lookups.where("word").equals(word).count();
    const note = entries.find((e) => e.note)?.note;
    const meaning = entries.find((e) => e.context?.meaning)?.context?.meaning;
    return {
      lists,
      ...(card && { card }),
      ...(note && { note }),
      ...(meaning && { meaning }),
      lookups: (searched ? (searched.count ?? 1) : 0) + read,
    };
  }, [word]);

export async function lookedUpUnsaved(min: number): Promise<{ word: string; lookups: number }[]> {
  const counts = new Map<string, number>();
  for (const item of await db.history.toArray()) counts.set(item.word, item.count ?? 1);
  for (const word of (await db.lookups.orderBy("word").keys()) as string[]) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const often = [...counts].filter(([, n]) => n >= min).map(([word]) => word);
  const saved = new Set((await db.entries.where("word").anyOf(often).toArray()).map((e) => e.word));
  return often.filter((w) => !saved.has(w)).map((word) => ({ word, lookups: counts.get(word) ?? 0 }));
}

export const useListsWith = (word: string) =>
  useLiveQuery(
    async () => new Set((await db.entries.where("word").equals(word).toArray()).map((e) => e.listId)),
    [word],
  );

export const useIsInList = (listId: number, word: string) =>
  useLiveQuery(async () => (await db.entries.where({ listId, word }).count()) > 0, [listId, word]);

export const useLists = () =>
  useLiveQuery(async () => {
    const lists = await db.lists.orderBy("position").toArray();
    const counts = await Promise.all(lists.map((l) => countEntries(l.id)));
    return lists.map((list, i) => ({ ...list, count: counts[i] ?? 0 }));
  });

export const useNotebook = () =>
  useLiveQuery(async () => {
    const annotations = await db.annotations.toArray();
    const books = (await db.books.toArray()).map(({ id, title, author, toc }) => ({
      id,
      title,
      toc,
      ...(author && { author }),
    }));
    return { annotations, books };
  });

export const useListWords = () =>
  useLiveQuery(async () => {
    const byList = new Map<number, string[]>();
    for (const { listId, word } of await db.entries.toArray()) {
      const words = byList.get(listId);
      if (words) words.push(word);
      else byList.set(listId, [word]);
    }
    const cards = new Map((await db.cards.toArray()).map((c) => [c.word, c]));
    return { byList, cards };
  });

export const useList = (listId: number) =>
  useLiveQuery(async () => (Number.isInteger(listId) ? ((await db.lists.get(listId)) ?? null) : null), [listId]);

export const useBooks = () => useLiveQuery(() => db.books.orderBy("openedAt").reverse().toArray());

export const useBookCount = () => useLiveQuery(() => db.books.count());

export const useBookWords = (bookId: number): BookWord[] | undefined =>
  useLiveQuery(async () => wordsOf(await bookLookups(bookId).toArray()), [bookId]);

export const useBook = (id: number) =>
  useLiveQuery(async () => (Number.isInteger(id) ? ((await db.books.get(id)) ?? null) : null), [id]);

export const useBookInProgress = () =>
  useLiveQuery(
    async () =>
      (await db.books
        .orderBy("openedAt")
        .reverse()
        .filter((b) => b.progress > 0 && b.progress < 0.995)
        .first()) ?? null,
  );

export const useAllEntries = (isEnabled: boolean) =>
  useLiveQuery(async () => {
    if (!isEnabled) return undefined;
    const byWord = new Map<string, ListEntry>();
    const all = (await db.entries.toArray()).sort((a, b) => a.addedAt - b.addedAt);
    for (const entry of all) {
      const kept = byWord.get(entry.word);

      if (!kept) byWord.set(entry.word, entry);
      else if (!kept.context && entry.context) byWord.set(entry.word, { ...kept, context: entry.context });
    }
    const cards = await db.cards.toArray();
    return { entries: [...byWord.values()], cards: new Map(cards.map((c) => [c.word, c])) };
  }, [isEnabled]);

export const useListEntries = (listId: number) =>
  useLiveQuery(async () => {
    if (!Number.isInteger(listId)) return undefined;
    const entries = await db.entries.where("listId").equals(listId).toArray();
    const cards = await db.cards
      .where("word")
      .anyOf(entries.map((e) => e.word))
      .toArray();
    return { entries, cards: new Map(cards.map((c) => [c.word, c])) };
  }, [listId]);
