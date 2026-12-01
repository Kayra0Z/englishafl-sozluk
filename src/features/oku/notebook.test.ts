import { describe, expect, it } from "vitest";
import type { Annotation } from "../../lib/db";
import { notebook, notebookCount, notebookMarkdown } from "./notebook";

const at = (section: number, block: number) => ({ section, block, offset: 0 });
const note = (id: number, bookId: number, place: [number, number], extra: Partial<Annotation> = {}): Annotation => ({
  id,
  bookId,
  section: place[0],
  kind: "highlight",
  anchor: { start: at(...place), end: at(...place) },
  quote: `quote ${id}`,
  createdAt: id,
  ...extra,
});

const books = [
  { id: 1, title: "Alice", author: "Lewis Carroll", toc: [] },
  { id: 2, title: "Çalıkuşu", toc: [] },
];

describe("Notlarım", () => {
  const all = [
    note(1, 1, [3, 0]),
    note(2, 1, [1, 4], { note: "Güzel cümle", color: "blue" }),
    note(3, 2, [0, 0]),
    note(4, 2, [0, 1], { kind: "bookmark" }),
    note(5, 9, [0, 0]),
  ];

  it("groups by book, the book with the newest first, each in reading order, without bookmarks", () => {
    const groups = notebook(all, books, "", null);
    expect(groups.map((g) => g.book.title)).toEqual(["Çalıkuşu", "Alice"]);
    expect(groups[1]?.annotations.map((a) => a.id)).toEqual([2, 1]);
    expect(notebookCount(groups)).toBe(3);
  });

  it("searches quotes, notes and titles, ignoring case and accents", () => {
    expect(notebook(all, books, "guzel", null).map((g) => g.annotations.map((a) => a.id))).toEqual([[2]]);
    expect(notebook(all, books, "calikusu", null).map((g) => g.book.id)).toEqual([2]);
  });

  it("filters by color, a highlight without one counting as yellow", () => {
    expect(notebookCount(notebook(all, books, "", "blue"))).toBe(1);
    expect(notebookCount(notebook(all, books, "", "yellow"))).toBe(2);
  });

  it("exports every book under one heading", () => {
    const text = notebookMarkdown(notebook(all, books, "", null));
    expect(text.startsWith("# Notlarım\n\n## Çalıkuşu")).toBe(true);
    expect(text).toContain("## Alice");
    expect(text).toContain("Güzel cümle");
  });
});
