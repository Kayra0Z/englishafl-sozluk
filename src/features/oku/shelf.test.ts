import { describe, expect, it } from "vitest";
import type { Book } from "../../lib/db";
import { inProgress, shelve, togglePick } from "./shelf";

const book = (id: number, title: string, author: string | undefined, progress: number): Book => ({
  id,
  title,
  author,
  progress,
  format: "epub",
  toc: [],
  charCount: 1,
  sectionCount: 1,
  sectionChars: [1],
  addedAt: id,
  openedAt: 10 - id,
});

const books = [
  book(1, "Çalıkuşu", "Reşat Nuri Güntekin", 0.4),
  book(2, "Alice's Adventures in Wonderland", "Lewis Carroll", 0),
  book(3, "Notlar", undefined, 1),
  book(4, "Dracula", "Bram Stoker", 0.2),
];
const titles = (list: Book[]) => list.map((b) => b.title);

describe("shelve", () => {
  it("orders by title in Turkish order, by author with the unknown last", () => {
    expect(titles(shelve(books, "title", "all", ""))).toEqual([
      "Alice's Adventures in Wonderland",
      "Çalıkuşu",
      "Dracula",
      "Notlar",
    ]);
    expect(titles(shelve(books, "author", "all", "")).at(-1)).toBe("Notlar");
    expect(titles(shelve(books, "opened", "all", ""))[0]).toBe("Çalıkuşu");
    expect(titles(shelve(books, "added", "all", ""))[0]).toBe("Dracula");
  });

  it("filters by state", () => {
    expect(titles(shelve(books, "title", "reading", ""))).toEqual(["Çalıkuşu", "Dracula"]);
    expect(titles(shelve(books, "title", "new", ""))).toEqual(["Alice's Adventures in Wonderland"]);
    expect(titles(shelve(books, "title", "finished", ""))).toEqual(["Notlar"]);
  });

  it("searches titles and authors without case or accents", () => {
    expect(titles(shelve(books, "title", "all", "calikusu"))).toEqual(["Çalıkuşu"]);
    expect(titles(shelve(books, "title", "all", "STOKER"))).toEqual(["Dracula"]);
    expect(shelve(books, "title", "finished", "dracula")).toEqual([]);
  });
});

describe("Okumaya devam", () => {
  it("offers the book opened last that is still being read", () => {
    const books = [
      { id: 1, progress: 0.3, openedAt: 10 },
      { id: 2, progress: 0.6, openedAt: 30 },
      { id: 3, progress: 1, openedAt: 50 },
      { id: 4, progress: 0, openedAt: 60 },
    ];
    expect(inProgress(books)?.id).toBe(2);
    expect(inProgress([{ id: 5, progress: 0, openedAt: 1 }])).toBeUndefined();
  });
});

describe("togglePick", () => {
  it("starts a selection with the book long-pressed and toggles the rest", () => {
    const one = togglePick(null, 1);
    expect([...(one ?? [])]).toEqual([1]);
    expect([...(togglePick(one, 2) ?? [])]).toEqual([1, 2]);
  });

  it("ends the selection when the last book is taken out", () => {
    expect(togglePick(new Set([1]), 1)).toBeNull();
  });
});
