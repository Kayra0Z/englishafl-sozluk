import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import type { ImportedBook } from "../features/oku/model";
import {
  type Backup,
  createBackup,
  createBookBackup,
  parseBackup,
  parseZipBackup,
  restoreBackup,
  restoreBooks,
} from "./backup";
import {
  addAnnotation,
  addBook,
  type Card,
  changeCollections,
  db,
  recordBookLookup,
  removeBook,
  restoreBook,
  restoreCollections,
  SAVED_LIST_ID,
  saveBookWords,
} from "./db";

const backup = (data: Partial<Backup>): Backup => ({
  app: "DilSözlük",
  format: 1,
  space: "en",
  exportedAt: 1000,
  lists: [],
  entries: [],
  cards: [],
  reviews: [],
  history: [],
  ...data,
});

const list = (id: number, name: string, kind: "saved" | "user" = "user") => ({
  id,
  kind,
  name,
  position: id,
  sort: "added" as const,
  createdAt: id,
  updatedAt: id,
});

const entry = (id: number, listId: number, word: string) => ({ id, listId, word, addedAt: id, position: id });

const card = (id: number, word: string, reps: number): Card => ({
  id,
  word,
  due: 1,
  state: 2,
  stability: 1,
  difficulty: 1,
  reps,
  lapses: 0,
});

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe("parseBackup", () => {
  it("rejects files that are not DilSözlük backups", () => {
    expect(parseBackup("not json").ok).toBe(false);
    expect(parseBackup(JSON.stringify({ app: "Other", format: 1 })).ok).toBe(false);
    expect(parseBackup(JSON.stringify([])).ok).toBe(false);
  });

  it("rejects a newer format with a reason", () => {
    expect(parseBackup(JSON.stringify(backup({ format: 99 })))).toEqual({
      ok: false,
      message: expect.stringContaining("daha yeni"),
    });
  });

  it("rejects malformed rows instead of importing part of them", () => {
    const bad = { ...backup({}), entries: [{ id: 1, listId: 1, word: 42, addedAt: 1 }] };
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });

  it("fills fields that older rows lack and treats missing tables as empty", () => {
    const parsed = parseBackup(
      JSON.stringify({
        app: "DilSözlük",
        format: 1,
        lists: [{ id: 2, kind: "user", name: "YDS", createdAt: 5 }],
        entries: [{ id: 1, listId: 2, word: "abate", addedAt: 7 }],
      }),
    );
    if (!parsed.ok) throw new Error(parsed.message);
    expect(parsed.backup.lists[0]).toMatchObject({ position: 5, sort: "added", updatedAt: 5 });
    expect(parsed.backup.entries[0]).toMatchObject({ position: 7 });
    expect(parsed.backup.cards).toEqual([]);
    expect(parsed.backup.space).toBe("en");
  });

  it("restores a language learned only into its own mode", () => {
    const german = JSON.stringify(backup({ format: 2, space: "de" }));
    expect(parseBackup(german)).toEqual({ ok: false, message: expect.stringContaining("English → Deutsch") });
    expect(parseBackup(german, "de").ok).toBe(true);
    expect(parseBackup(JSON.stringify(backup({})), "de")).toEqual({
      ok: false,
      message: expect.stringContaining("İngilizce"),
    });
  });

  it("writes English as format 1, so apps from before the modes still read it", async () => {
    const saved = await createBackup();
    expect(saved).toMatchObject({ format: 1, space: "en" });
  });
});

describe("restoreBackup", () => {
  it("round-trips through replace", async () => {
    await db.lists.add(list(2, "YDS"));
    await db.entries.bulkAdd([entry(1, SAVED_LIST_ID, "run"), entry(2, 2, "abate")]);
    await db.history.put({ word: "run", at: 9 });
    const saved = await createBackup();

    await db.entries.clear();
    await db.lists.add(list(3, "Silinecek"));
    const parsed = parseBackup(JSON.stringify(saved));
    if (!parsed.ok) throw new Error(parsed.message);
    await restoreBackup(parsed.backup, "replace");

    expect((await db.lists.toArray()).map((l) => l.name)).toEqual(["Kaydedilenler", "YDS"]);
    expect((await db.entries.toArray()).map((e) => e.word)).toEqual(["run", "abate"]);
    expect(await db.history.toArray()).toEqual([{ word: "run", at: 9 }]);
  });

  it("merges without losing or duplicating anything on this device", async () => {
    await db.lists.add(list(2, "YDS"));
    await db.entries.bulkAdd([entry(1, SAVED_LIST_ID, "run"), entry(2, 2, "abate")]);
    await db.history.bulkPut([
      { word: "run", at: 50, count: 5 },
      { word: "go", at: 10, count: 4 },
    ]);
    await db.cards.add(card(1, "run", 5));

    await restoreBackup(
      backup({
        lists: [list(7, "Kaydedilenler", "saved"), list(8, "YDS"), list(9, "Yeni")],
        entries: [entry(1, 7, "run"), entry(2, 7, "walk"), entry(3, 8, "abate"), entry(4, 9, "candid")],
        cards: [card(4, "run", 99), card(5, "walk", 1)],
        reviews: [
          { id: 1, cardId: 4, at: 1, rating: 3 },
          { id: 2, cardId: 5, at: 2, rating: 4 },
        ],
        history: [
          { word: "run", at: 20, count: 2 },
          { word: "go", at: 30, count: 2 },
        ],
      }),
      "merge",
    );

    const lists = await db.lists.toArray();
    expect(lists.map((l) => l.name)).toEqual(["Kaydedilenler", "YDS", "Yeni"]);
    const words = async (listId: number) =>
      (await db.entries.where("listId").equals(listId).toArray()).map((e) => e.word);
    expect(await words(SAVED_LIST_ID)).toEqual(["run", "walk"]);
    expect(await words(2)).toEqual(["abate"]);
    const added = lists.find((l) => l.name === "Yeni");
    expect(added && (await words(added.id))).toEqual(["candid"]);

    expect((await db.cards.where("word").equals("run").first())?.reps).toBe(5);
    const walk = await db.cards.where("word").equals("walk").first();
    const reviews = await db.reviews.toArray();
    expect(reviews).toHaveLength(1);
    expect(reviews[0]?.cardId).toBe(walk?.id);

    expect(await db.history.get("run")).toEqual({ word: "run", at: 50, count: 5 });
    expect(await db.history.get("go")).toEqual({ word: "go", at: 30, count: 4 });
  });
});

const imported = (title: string): ImportedBook => ({
  title,
  author: "Yazar",
  lang: "en",
  cover: new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
  toc: [{ title: "Bir", locator: { section: 0, block: 0, offset: 0 }, depth: 0 }],
  sections: [
    {
      title: "Bir",
      blocks: [
        { type: "heading", level: 2, runs: [{ text: "Bir" }] },
        {
          type: "paragraph",
          runs: [{ text: "Hello " }, { text: "world", marks: ["i"], note: { section: 1, block: 0, offset: 0 } }],
        },
        { type: "image", image: new Blob([new Uint8Array([9, 9])], { type: "image/jpeg" }), alt: "a map" },
      ],
    },
    { blocks: [{ type: "footnote", runs: [{ text: "A note." }] }] },
  ],
  charCount: 22,
});

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

describe("books", () => {
  it("adds a book with its sections and per-section sizes", async () => {
    const id = await addBook(imported("Kitap"), "epub");
    const book = await db.books.get(id);
    expect(book).toMatchObject({ title: "Kitap", sectionCount: 2, sectionChars: [14, 7], progress: 0 });
    expect(await db.sections.where("[bookId+index]").between([id, 0], [id, 9]).count()).toBe(2);
  });

  it("removes a book with everything it has, and undo puts it all back", async () => {
    const id = await addBook(imported("Kitap"), "txt", new Blob(["text"]));
    await recordBookLookup("run", { bookId: id, sentence: "They run." });
    const removed = await removeBook(id);
    expect(await db.books.count()).toBe(0);
    expect(await db.sections.count()).toBe(0);
    expect(await db.bookFiles.count()).toBe(0);
    expect(await db.lookups.count()).toBe(0);
    if (!removed) throw new Error("nothing removed");
    await restoreBook(removed);
    expect((await db.books.get(id))?.title).toBe("Kitap");
    expect(await db.sections.count()).toBe(2);
    expect(await db.bookFiles.count()).toBe(1);
    expect(await db.lookups.count()).toBe(1);
  });

  it("round-trips through a zip backup, images and cover included", async () => {
    const id = await addBook(imported("Kitap"), "epub");
    await db.books.update(id, {
      progress: 0.5,
      locator: { section: 1, block: 0, offset: 2 },
      collections: ["Okul", "Roman"],
    });
    await recordBookLookup("run", { bookId: id, sentence: "They run.", locator: { section: 0, block: 1, offset: 5 } });
    const anchor = { start: { section: 0, block: 1, offset: 0 }, end: { section: 0, block: 1, offset: 4 } };
    await addAnnotation({
      bookId: id,
      section: 0,
      kind: "highlight",
      anchor,
      quote: "They",
      note: "Not",
      color: "blue",
    });

    await db.entries.add({
      listId: SAVED_LIST_ID,
      word: "run",
      addedAt: 1,
      position: 1,
      context: { sentence: "They run.", bookId: id, locator: { section: 0, block: 1, offset: 5 } },
    } as never);
    const zip = await bytesOf(await createBookBackup());
    await db.delete();
    await db.open();

    const otherId = await addBook(imported("Önceki"), "txt");
    expect(otherId).toBe(id);

    const parsed = await parseZipBackup(zip);
    if (!parsed.ok) throw new Error(parsed.message);
    expect(parsed.archive.books).toHaveLength(1);
    await restoreBackup(parsed.backup, "merge");
    expect(await restoreBooks(parsed.archive, "merge")).toBe(1);

    const books = await db.books.toArray();
    const book = books.find((b) => b.title === "Kitap");
    expect(book?.id).not.toBe(id);
    const restoredEntry = await db.entries.where("word").equals("run").first();
    expect(restoredEntry?.context?.bookId).toBe(book?.id);
    expect(book).toMatchObject({
      title: "Kitap",
      progress: 0.5,
      locator: { section: 1, block: 0, offset: 2 },
      collections: ["Okul", "Roman"],
    });
    expect(book?.cover && [...(await bytesOf(book.cover))]).toEqual([1, 2, 3]);
    const [first] = await db.sections
      .where("[bookId+index]")
      .between([book?.id ?? 0, 0], [book?.id ?? 0, 9])
      .toArray();
    expect(first?.blocks[1]).toEqual(imported("x").sections[0]?.blocks[1]);
    const image = first?.blocks[2];
    expect(image?.type === "image" && [...(await bytesOf(image.image))]).toEqual([9, 9]);
    expect(image?.type === "image" && image.image.type).toBe("image/jpeg");
    expect(await db.lookups.toArray()).toMatchObject([{ word: "run", bookId: book?.id, sentence: "They run." }]);
    expect(await db.annotations.toArray()).toMatchObject([
      { bookId: book?.id, anchor, quote: "They", note: "Not", color: "blue" },
    ]);

    expect(await restoreBooks(parsed.archive, "merge")).toBe(0);
    await addBook(imported("Başka"), "txt");
    expect(await restoreBooks(parsed.archive, "replace")).toBe(1);
    expect((await db.books.toArray()).map((b) => b.title)).toEqual(["Kitap"]);
  });

  it("changes a collection across books, and undo puts each book back as it was", async () => {
    const a = await addBook(imported("A"), "txt");
    const b = await addBook(imported("B"), "txt");
    await changeCollections(() => ["Okul"], [a]);
    const before = await changeCollections((names) => (names ? undefined : ["Yeni"]));
    expect((await db.books.get(a))?.collections).toBeUndefined();
    expect((await db.books.get(b))?.collections).toEqual(["Yeni"]);
    await restoreCollections(before);
    expect((await db.books.get(a))?.collections).toEqual(["Okul"]);
    expect((await db.books.get(b))?.collections).toBeUndefined();
  });

  it("saves a book's looked-up words as a list, once each, with their sentences", async () => {
    const id = await addBook(imported("Kitap"), "epub");
    await recordBookLookup("run", { bookId: id, sentence: "They run." });
    await recordBookLookup("give up", { bookId: id, sentence: "Never give up." });
    await recordBookLookup("run", { bookId: id, sentence: "Run again." });
    const first = await saveBookWords(id, "Kitap");
    expect(first.added).toBe(2);
    const entries = await db.entries.where("listId").equals(first.listId).sortBy("position");
    expect(entries.map((e) => [e.word, e.context?.sentence])).toEqual([
      ["run", "They run."],
      ["give up", "Never give up."],
    ]);
    await recordBookLookup("tide", { bookId: id });
    const second = await saveBookWords(id, "Kitap");
    expect(second).toEqual({ listId: first.listId, added: 1 });
    expect(await db.lists.filter((l) => l.name === "Kitap").count()).toBe(1);
  });

  it("rejects a zip that is not a backup, and a backup with a malformed book", async () => {
    const { createZip } = await import("../features/oku/import/zip");
    const text = (name: string, value: unknown) => ({ name, data: new TextEncoder().encode(JSON.stringify(value)) });
    const other = await bytesOf(await createZip([text("mimetype", "x")]));
    expect((await parseZipBackup(other)).ok).toBe(false);
    const broken = await bytesOf(
      await createZip([text("backup.json", { ...backup({}), books: [{ id: 1, title: 3 }] })]),
    );
    expect(await parseZipBackup(broken)).toEqual({ ok: false, message: expect.stringContaining("bozuk") });
  });
});
