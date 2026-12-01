import { describe, expect, it } from "vitest";
import type { Annotation } from "../../lib/db";
import { annotationGroups, annotationsMarkdown, excerpt } from "./annotations";

const mark = (section: number, quote: string, extra: Partial<Annotation> = {}): Annotation => ({
  id: section,
  bookId: 1,
  section,
  kind: "highlight",
  anchor: { start: { section, block: 0, offset: 0 }, end: { section, block: 0, offset: quote.length } },
  quote,
  createdAt: 0,
  ...extra,
});

describe("annotationsMarkdown", () => {
  it("lists highlights and notes under their chapters, without bookmarks", () => {
    const toc = [
      { title: "Bir", depth: 0, locator: { section: 0, block: 0, offset: 0 } },
      { title: "İki", depth: 0, locator: { section: 2, block: 0, offset: 0 } },
    ];
    const md = annotationsMarkdown({ title: "Alice", author: "Lewis Carroll", toc }, [
      mark(0, "Down the\nRabbit-Hole"),
      mark(1, "Curiouser", { note: " Çok tuhaf " }),
      mark(2, "here", { kind: "bookmark" }),
      mark(3, "Tea"),
    ]);
    expect(md).toBe(
      "# Alice\n\n*Lewis Carroll*\n\n## Bir\n\n> Down the Rabbit-Hole\n\n> Curiouser\n\nÇok tuhaf\n\n## İki\n\n> Tea\n",
    );
  });
});

describe("annotationGroups", () => {
  it("groups by chapter in reading order and puts lost ones last", () => {
    const toc = [
      { title: "Bir", depth: 0, locator: { section: 0, block: 0, offset: 0 } },
      { title: "İki", depth: 0, locator: { section: 2, block: 0, offset: 0 } },
    ];
    const groups = annotationGroups(toc, [
      mark(0, "a"),
      mark(1, "b"),
      mark(2, "c", { kind: "bookmark" }),
      mark(3, "d"),
      mark(4, "e", { orphan: true }),
    ]);
    expect(groups.map((g) => [g.title, g.annotations.map((a) => a.quote).join("")])).toEqual([
      ["Bir", "ab"],
      ["İki", "d"],
      ["Yeri bulunamadı", "e"],
    ]);
  });
});

describe("excerpt", () => {
  it("cuts long text at a word", () => {
    expect(excerpt("short")).toBe("short");
    expect(excerpt("alpha beta gamma delta", 14)).toBe("alpha beta…");
  });
});
