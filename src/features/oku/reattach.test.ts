import { describe, expect, it } from "vitest";
import type { Annotation } from "../../lib/db";
import { type Block, blockText } from "./model";
import { type BookText, indexSection, reattach } from "./reattach";

const p = (text: string): Block => ({ type: "paragraph", runs: [{ text }] });
const book = (...sections: Block[][]): BookText => ({
  sections,
  sectionChars: sections.map((blocks) => blocks.reduce((n, b) => n + blockText(b).length, 0)),
});

const highlight = (id: number, quote: string, section: number, block: number, offset: number): Annotation => ({
  id,
  bookId: 1,
  section,
  kind: "highlight",
  anchor: { start: { section, block, offset }, end: { section, block, offset: offset + quote.length } },
  quote,
  createdAt: 0,
});

describe("indexSection", () => {
  it("reads blocks like a selection: one space between blocks, plain apostrophes, no format characters", () => {
    const { text, at } = indexSection([p("It’s  late.­"), p("Run!")]);
    expect(text).toBe("It's late. Run!");
    expect(at[text.indexOf("R")]).toEqual({ block: 1, offset: 0 });
    expect(at[text.indexOf("l")]).toEqual({ block: 0, offset: 6 });
  });
});

describe("reattach", () => {
  const before = book(
    [p("Chapter one."), p("The cat sat on the mat. It was a fine day.")],
    [p("Chapter two. The end came soon.")],
  );

  it("finds quotes that moved (a preface added, a paragraph split)", () => {
    const after = book(
      [p("A preface the old edition lacked.")],
      [p("Chapter one."), p("The cat sat on the mat."), p("It was a fine day.")],
      [p("Chapter two. The end came soon.")],
    );
    const result = reattach(
      [highlight(1, "the mat. It was", 0, 1, 15), highlight(2, "The end came", 1, 0, 13)],
      { locator: { section: 1, block: 0, offset: 13 }, progress: 0.6 },
      before,
      after,
    );
    expect(result.found).toBe(2);
    expect(result.annotations[0]?.anchor).toEqual({
      start: { section: 1, block: 1, offset: 15 },
      end: { section: 1, block: 2, offset: 6 },
    });
    expect(result.annotations[1]?.anchor.start).toEqual({ section: 2, block: 0, offset: 13 });
    expect(result.annotations[1]?.section).toBe(2);
    expect(result.locator).toEqual({ section: 2, block: 0, offset: 13 });
  });

  it("matches a lightly edited quote nearby, and keeps what it can't find as an orphan", () => {
    const after = book(
      [p("Chapter one."), p("The cat sat on the old mat. It was a fine day.")],
      [p("Chapter two. Nothing.")],
    );
    const result = reattach(
      [
        highlight(1, "The cat sat on the mat. It was a fine day.", 0, 1, 0),
        highlight(2, "The end came soon.", 1, 0, 13),
      ],
      { locator: undefined, progress: 0 },
      before,
      after,
    );
    expect(result.annotations[0]?.orphan).toBeUndefined();
    expect(result.annotations[0]?.anchor.start).toEqual({ section: 0, block: 1, offset: 0 });
    expect(result.annotations[1]?.orphan).toBe(true);
    expect(result.annotations[1]?.quote).toBe("The end came soon.");
    expect(result.orphans).toBe(1);
  });

  it("picks the occurrence nearest to where the quote was", () => {
    const twice = book([p("Yes. Intro."), p("Yes. Middle.")], [p("Yes. End.")]);
    const result = reattach([highlight(1, "Yes.", 1, 0, 0)], { locator: undefined, progress: 0 }, twice, twice);
    expect(result.annotations[0]?.anchor.start).toEqual({ section: 1, block: 0, offset: 0 });
  });
});
