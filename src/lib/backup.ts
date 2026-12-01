import { createZip, type ZipEntry, ZipReader } from "../features/oku/import/zip";
import type { Block, Run, TocEntry } from "../features/oku/model";
import {
  type Annotation,
  type Book,
  type BookSection,
  type Card,
  db,
  type HistoryItem,
  type ListEntry,
  type Locator,
  type Lookup,
  type Review,
  SAVED_LIST_ID,
  type WordList,
} from "./db";
import { tOf } from "./i18n";
import { LANGUAGE_NAMES } from "./languages";
import { BOOT_SPACE, MODES } from "./modes";
import type { Space } from "./settings";
import { LIB } from "./strings";

export const BACKUP_FORMAT = 2;
const formatOf = (space: Space) => (space === "en" ? 1 : 2);

const APP = "DilSözlük";

export interface Backup {
  app: typeof APP;
  format: number;

  space: Space;
  exportedAt: number;
  lists: WordList[];
  entries: ListEntry[];
  cards: Card[];
  reviews: Review[];
  history: HistoryItem[];
}

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; message: string };

export async function createBackup(): Promise<Backup> {
  return db.transaction("r", [db.lists, db.entries, db.cards, db.reviews, db.history], async () => ({
    app: APP,
    format: formatOf(BOOT_SPACE),
    space: BOOT_SPACE,
    exportedAt: Date.now(),
    lists: await db.lists.toArray(),
    entries: await db.entries.toArray(),
    cards: await db.cards.toArray(),
    reviews: await db.reviews.toArray(),
    history: await db.history.toArray(),
  }));
}

export const backupFileName = (date: Date, extension: "json" | "zip" = "json") =>
  `englishafl-sozluk-yedek-${date.toISOString().slice(0, 10)}.${extension}`;

type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === "string";

const LIST_KINDS = new Set(["saved", "user", "imported"]);
const LIST_SORTS = new Set(["added", "alpha", "frequency", "difficulty", "studied", "manual"]);

const validators = {
  lists: (r: Row) => isNum(r.id) && isStr(r.name) && LIST_KINDS.has(r.kind as string) && isNum(r.createdAt),
  entries: (r: Row) => isNum(r.id) && isNum(r.listId) && isStr(r.word) && r.word !== "" && isNum(r.addedAt),
  cards: (r: Row) => isNum(r.id) && isStr(r.word) && isNum(r.due) && [0, 1, 2, 3].includes(r.state as number),
  reviews: (r: Row) => isNum(r.id) && isNum(r.cardId) && isNum(r.at) && [1, 2, 3, 4].includes(r.rating as number),
  history: (r: Row) => isStr(r.word) && isNum(r.at) && (r.count === undefined || isNum(r.count)),
} as const;
type TableName = keyof typeof validators;

export function parseBackup(text: string, space: Space = BOOT_SPACE): ParsedBackup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, message: tOf(LIB).notABackup };
  }
  if (!isRow(data) || data.app !== APP || !isNum(data.format)) {
    return { ok: false, message: tOf(LIB).notABackup };
  }
  if (data.format > BACKUP_FORMAT) {
    return { ok: false, message: tOf(LIB).newerBackup };
  }
  const from: Space = data.space === "de" ? "de" : "en";
  if (from !== space) {
    return {
      ok: false,
      message: tOf(LIB).otherSpace(
        tOf(LANGUAGE_NAMES)[from],
        from === "de" ? MODES["en-de"].label : tOf(LIB).or(MODES["tr-en"].label, MODES["en-en"].label),
      ),
    };
  }
  const tables = {} as Record<TableName, Row[]>;
  for (const name of Object.keys(validators) as TableName[]) {
    const rows = data[name] ?? [];
    if (!Array.isArray(rows) || !rows.every((r) => isRow(r) && validators[name](r))) {
      return { ok: false, message: tOf(LIB).corruptBackup };
    }
    tables[name] = rows;
  }
  const now = Date.now();
  return {
    ok: true,
    backup: {
      app: APP,
      format: data.format,
      space: from,
      exportedAt: isNum(data.exportedAt) ? data.exportedAt : now,
      lists: (tables.lists as unknown as WordList[]).map((l) => ({
        ...l,
        position: isNum(l.position) ? l.position : l.createdAt,
        sort: LIST_SORTS.has(l.sort) ? l.sort : "added",
        updatedAt: isNum(l.updatedAt) ? l.updatedAt : l.createdAt,
      })),
      entries: (tables.entries as unknown as ListEntry[]).map((e) => ({
        ...e,
        position: isNum(e.position) ? e.position : e.addedAt,
      })),
      cards: tables.cards as unknown as Card[],
      reviews: tables.reviews as unknown as Review[],
      history: tables.history as unknown as HistoryItem[],
    },
  };
}

export function summarize(backup: Backup, archive?: BookArchive): { lists: number; words: number; books: number } {
  return {
    lists: backup.lists.length,
    words: new Set(backup.entries.map((e) => e.word)).size,
    books: archive?.books.length ?? 0,
  };
}

const CHUNK = 500;

async function bulkAddInChunks<T>(table: { bulkAdd(rows: T[]): Promise<unknown> }, rows: T[]) {
  for (let i = 0; i < rows.length; i += CHUNK) await table.bulkAdd(rows.slice(i, i + CHUNK));
}

function withoutId<T extends { id: number }>({ id: _id, ...rest }: T): Omit<T, "id"> {
  return rest;
}

export async function restoreBackup(backup: Backup, mode: "merge" | "replace"): Promise<void> {
  const tables = [db.lists, db.entries, db.cards, db.reviews, db.history];
  await db.transaction("rw", tables, async () => {
    if (mode === "replace") {
      await Promise.all(tables.map((t) => t.clear()));
      await bulkAddInChunks(db.lists, backup.lists);
      await bulkAddInChunks(db.entries, backup.entries);
      await bulkAddInChunks(db.cards, backup.cards);
      await bulkAddInChunks(db.reviews, backup.reviews);
      await bulkAddInChunks(db.history, backup.history);
      if (!(await db.lists.get(SAVED_LIST_ID))) {
        const now = Date.now();
        await db.lists.add({
          id: SAVED_LIST_ID,
          kind: "saved",
          name: "Kaydedilenler",
          position: 0,
          sort: "added",
          createdAt: now,
          updatedAt: now,
        });
      }
      return;
    }

    const listIds = new Map<number, number>();
    const local = await db.lists.toArray();
    for (const list of backup.lists) {
      const match =
        list.kind === "saved"
          ? local.find((l) => l.kind === "saved")
          : local.find((l) => l.kind === list.kind && l.name === list.name);
      listIds.set(list.id, match ? match.id : await db.lists.add(withoutId(list) as WordList));
    }

    const newEntries: Omit<ListEntry, "id">[] = [];
    for (const entry of backup.entries) {
      const listId = listIds.get(entry.listId);
      if (listId === undefined) continue;
      if (await db.entries.where({ listId, word: entry.word }).count()) continue;
      newEntries.push({ ...withoutId(entry), listId });
    }
    await bulkAddInChunks(db.entries, newEntries as ListEntry[]);

    const cardIds = new Map<number, number>();
    for (const card of backup.cards) {
      if (await db.cards.where("word").equals(card.word).count()) continue;
      cardIds.set(card.id, await db.cards.add(withoutId(card) as Card));
    }
    const newReviews = backup.reviews.flatMap((r) => {
      const cardId = cardIds.get(r.cardId);
      return cardId === undefined ? [] : [{ ...withoutId(r), cardId }];
    });
    await bulkAddInChunks(db.reviews, newReviews as Review[]);

    const history = await db.history.bulkGet(backup.history.map((h) => h.word));
    const mergedHistory: HistoryItem[] = [];
    for (const [i, h] of backup.history.entries()) {
      const current = history[i];
      const count = Math.max(current?.count ?? 1, h.count ?? 1);
      if (!current || current.at < h.at) {
        mergedHistory.push(count > 1 || h.count !== undefined ? { ...h, count } : h);
      } else if (count > (current.count ?? 1)) {
        mergedHistory.push({ ...current, count });
      }
    }
    for (let i = 0; i < mergedHistory.length; i += CHUNK) await db.history.bulkPut(mergedHistory.slice(i, i + CHUNK));
  });
}

const BACKUP_ENTRY = "backup.json";

type BackupBook = Omit<Book, "cover"> & { cover?: string; coverType?: string };

type StoredBlock =
  | Exclude<Block, { type: "image" }>
  | { type: "image"; media: string; mediaType: string; alt?: string };

type StoredLookup = Omit<Lookup, "id" | "bookId">;
type StoredAnnotation = Omit<Annotation, "id" | "bookId">;

interface StoredBook {
  sections: { index: number; title?: string; blocks: StoredBlock[] }[];
  lookups?: StoredLookup[];
  annotations?: StoredAnnotation[];
}

export interface BookArchive {
  zip: ZipReader;
  books: BackupBook[];
}

const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

export async function createBookBackup(): Promise<Blob> {
  const backup = await createBackup();
  const books = await db.books.toArray();
  const entries: ZipEntry[] = [];
  const rows: BackupBook[] = [];
  for (const { cover, pageCounts: _cache, ...book } of books) {
    const media: { name: string; image: Blob }[] = [];
    const addMedia = (image: Blob) => {
      const name = `books/${book.id}/${media.length}`;
      media.push({ name, image });
      return name;
    };
    const sections = await db.sections
      .where("[bookId+index]")
      .between([book.id, 0], [book.id, Number.MAX_SAFE_INTEGER])
      .toArray();
    const lookups = await db.lookups
      .where("[bookId+at]")
      .between([book.id, 0], [book.id, Number.MAX_SAFE_INTEGER])
      .toArray();
    const annotations = await db.annotations
      .where("[bookId+section]")
      .between([book.id, 0], [book.id, Number.MAX_SAFE_INTEGER])
      .toArray();
    const stored: StoredBook = {
      lookups: lookups.map(({ id: _id, bookId: _bookId, ...lookup }) => lookup),
      annotations: annotations.map(({ id: _id, bookId: _bookId, ...annotation }) => annotation),
      sections: sections.map(({ index, title, blocks }) => ({
        index,
        title,
        blocks: blocks.map(
          (block): StoredBlock =>
            block.type === "image"
              ? { type: "image", media: addMedia(block.image), mediaType: block.image.type, alt: block.alt }
              : block,
        ),
      })),
    };
    rows.push({ ...book, ...(cover && { cover: addMedia(cover), coverType: cover.type }) });
    entries.push({ name: `books/${book.id}.json`, data: encode(stored) });
    for (const { name, image } of media) {
      entries.push({ name, data: new Uint8Array(await image.arrayBuffer()), isStored: true });
    }
  }
  entries.unshift({ name: BACKUP_ENTRY, data: encode({ ...backup, books: rows }) });
  return createZip(entries);
}

const isLocator = (v: unknown): v is Locator =>
  isRow(v) && Number.isInteger(v.section) && Number.isInteger(v.block) && Number.isInteger(v.offset);
const MARKS = new Set(["i", "b", "sup", "sub", "code"]);
const isRun = (v: unknown): v is Run =>
  isRow(v) &&
  isStr(v.text) &&
  (v.marks === undefined || (Array.isArray(v.marks) && v.marks.every((m) => MARKS.has(m)))) &&
  (v.href === undefined || isStr(v.href)) &&
  (v.to === undefined || isLocator(v.to)) &&
  (v.note === undefined || isLocator(v.note));
const isRuns = (v: unknown): v is Run[] => Array.isArray(v) && v.every(isRun);

function isStoredBlock(v: unknown): v is StoredBlock {
  if (!isRow(v)) return false;
  switch (v.type) {
    case "heading":
      return isRuns(v.runs) && [1, 2, 3, 4, 5, 6].includes(v.level as number);
    case "paragraph":
    case "quote":
    case "footnote":
      return isRuns(v.runs);
    case "listItem":
      return isRuns(v.runs) && Number.isInteger(v.depth) && typeof v.ordered === "boolean";
    case "preformatted":
      return isStr(v.text);
    case "image":
      return isStr(v.media) && isStr(v.mediaType) && (v.alt === undefined || isStr(v.alt));
    case "rule":
      return true;
    case "table":
      return Array.isArray(v.rows) && v.rows.every((row) => Array.isArray(row) && row.every(isRuns));
    default:
      return false;
  }
}

const isToc = (v: unknown): v is TocEntry[] =>
  Array.isArray(v) && v.every((e) => isRow(e) && isStr(e.title) && isLocator(e.locator) && isNum(e.depth));
const FORMATS = new Set(["txt", "paste", "epub", "pdf", "article", "html", "md", "fb2", "docx", "mobi"]);

const isBackupBook = (r: unknown): r is BackupBook =>
  isRow(r) &&
  isNum(r.id) &&
  isStr(r.title) &&
  FORMATS.has(r.format as string) &&
  isToc(r.toc) &&
  isNum(r.progress) &&
  isNum(r.charCount) &&
  Number.isInteger(r.sectionCount) &&
  Array.isArray(r.sectionChars) &&
  r.sectionChars.every(isNum) &&
  (r.locator === undefined || isLocator(r.locator)) &&
  (r.cover === undefined || isStr(r.cover)) &&
  (r.collections === undefined || (Array.isArray(r.collections) && r.collections.every(isStr)));

export type ParsedZipBackup = { ok: true; backup: Backup; archive: BookArchive } | { ok: false; message: string };

export async function parseZipBackup(bytes: Uint8Array<ArrayBuffer>): Promise<ParsedZipBackup> {
  let zip: ZipReader;
  let text: string;
  try {
    zip = new ZipReader(bytes);
    if (!zip.has(BACKUP_ENTRY)) return { ok: false, message: tOf(LIB).notABackup };
    text = await zip.text(BACKUP_ENTRY);
  } catch {
    return { ok: false, message: tOf(LIB).notABackup };
  }
  const parsed = parseBackup(text);
  if (!parsed.ok) return parsed;
  const books: unknown = (JSON.parse(text) as Row).books ?? [];
  if (!Array.isArray(books) || !books.every(isBackupBook)) return { ok: false, message: tOf(LIB).corruptBackup };
  if (!books.every((b) => zip.has(`books/${b.id}.json`) && (b.cover === undefined || zip.has(b.cover)))) {
    return { ok: false, message: tOf(LIB).corruptBackup };
  }
  return { ok: true, backup: parsed.backup, archive: { zip, books } };
}

const isStoredLookup = (v: unknown): v is StoredLookup =>
  isRow(v) &&
  isStr(v.word) &&
  isNum(v.at) &&
  (v.sentence === undefined || isStr(v.sentence)) &&
  (v.locator === undefined || isLocator(v.locator));

const isStoredAnnotation = (v: unknown): v is StoredAnnotation =>
  isRow(v) &&
  (v.kind === "highlight" || v.kind === "note" || v.kind === "bookmark") &&
  Number.isInteger(v.section) &&
  isRow(v.anchor) &&
  isLocator(v.anchor.start) &&
  isLocator(v.anchor.end) &&
  isStr(v.quote) &&
  isNum(v.createdAt) &&
  (v.note === undefined || isStr(v.note)) &&
  (v.color === undefined || isStr(v.color));

async function readBook(
  zip: ZipReader,
  book: BackupBook,
): Promise<{ sections: Omit<BookSection, "bookId">[]; lookups: StoredLookup[]; annotations: StoredAnnotation[] }> {
  const data: unknown = JSON.parse(await zip.text(`books/${book.id}.json`));
  const sections = isRow(data) ? data.sections : undefined;
  const lookups = isRow(data) ? (data.lookups ?? []) : undefined;
  const annotations = isRow(data) ? (data.annotations ?? []) : undefined;
  const isValid =
    Array.isArray(sections) &&
    sections.every(
      (s) =>
        isRow(s) &&
        Number.isInteger(s.index) &&
        (s.title === undefined || isStr(s.title)) &&
        Array.isArray(s.blocks) &&
        s.blocks.every(isStoredBlock),
    ) &&
    Array.isArray(lookups) &&
    lookups.every(isStoredLookup) &&
    Array.isArray(annotations) &&
    annotations.every(isStoredAnnotation);
  if (!isValid) throw new Error(tOf(LIB).corruptBackup);
  const out: Omit<BookSection, "bookId">[] = [];
  for (const { index, title, blocks } of (data as StoredBook).sections) {
    const restored: Block[] = [];
    for (const block of blocks) {
      if (block.type !== "image") restored.push(block);
      else if (zip.has(block.media)) {
        const image = new Blob([await zip.read(block.media)], { type: block.mediaType });
        restored.push({ type: "image", image, alt: block.alt });
      }
    }
    out.push({ index, title, blocks: restored });
  }
  return { sections: out, lookups, annotations };
}

export async function restoreBooks(archive: BookArchive, mode: "merge" | "replace"): Promise<number> {
  const tables = [db.books, db.sections, db.bookFiles, db.annotations, db.lookups];
  if (mode === "replace") await db.transaction("rw", tables, () => Promise.all(tables.map((t) => t.clear())));
  const local = await db.books.toArray();
  const bookIds = new Map<number, number>();
  let added = 0;
  for (const book of archive.books) {
    const existing = local.find(
      (b) => b.title === book.title && b.author === book.author && b.charCount === book.charCount,
    );
    if (existing) {
      bookIds.set(book.id, existing.id);
      continue;
    }
    const { sections, lookups, annotations } = await readBook(archive.zip, book);
    const { id: oldId, cover, coverType, ...row } = book;
    const image = cover ? new Blob([await archive.zip.read(cover)], { type: coverType ?? "" }) : undefined;
    const newId = await db.transaction("rw", [db.books, db.sections, db.lookups, db.annotations], async () => {
      const id = await db.books.add({ ...row, ...(image && { cover: image }) } as Book);
      const rows = sections.map((s) => ({ ...s, bookId: id }));
      for (let i = 0; i < rows.length; i += CHUNK) await db.sections.bulkAdd(rows.slice(i, i + CHUNK));
      const looked = lookups.map((l) => ({ ...l, bookId: id }) as Lookup);
      for (let i = 0; i < looked.length; i += CHUNK) await db.lookups.bulkAdd(looked.slice(i, i + CHUNK));
      const marks = annotations.map((a) => ({ ...a, bookId: id }) as Annotation);
      for (let i = 0; i < marks.length; i += CHUNK) await db.annotations.bulkAdd(marks.slice(i, i + CHUNK));
      return id;
    });
    bookIds.set(oldId, newId);
    added++;
  }

  if (bookIds.size > 0) {
    await db.transaction("rw", db.entries, async () => {
      await db.entries.toCollection().modify((entry) => {
        const oldId = entry.context?.bookId;
        if (oldId === undefined) return;
        const mapped = bookIds.get(oldId);
        if (mapped !== undefined && entry.context) entry.context.bookId = mapped;
      });
    });
  }
  return added;
}
