import { describe, expect, it } from "vitest";
import type { Block } from "./model";
import { chapterProgress, decodeLocator, encodeLocator, locatorIn, pageIn, progressAt, sectionAt } from "./position";

const p = (text: string): Block => ({ type: "paragraph", runs: [{ text }] });
const blocks: Block[] = [p("aaaa"), { type: "rule" }, p("bbbbbb")];

describe("progressAt", () => {
  it("counts the sections and blocks before the position, plus the offset", () => {
    expect(progressAt([10, 10], { section: 0, block: 0, offset: 0 }, blocks)).toBe(0);
    expect(progressAt([10, 10], { section: 1, block: 2, offset: 3 }, blocks)).toBe((10 + 4 + 3) / 20);
  });

  it("is 0 for an empty book and never above 1", () => {
    expect(progressAt([], { section: 0, block: 0, offset: 0 }, [])).toBe(0);
    expect(progressAt([5], { section: 0, block: 0, offset: 50 }, blocks)).toBe(1);
  });
});

describe("sectionAt / locatorIn", () => {
  it("finds the section and the characters into it", () => {
    expect(sectionAt([10, 20, 10], 0)).toEqual({ section: 0, chars: 0 });
    expect(sectionAt([10, 20, 10], 0.5)).toEqual({ section: 1, chars: 10 });
    expect(sectionAt([10, 20, 10], 1)).toEqual({ section: 2, chars: 10 });
  });

  it("turns characters into a block and offset, skipping empty blocks", () => {
    expect(locatorIn(3, blocks, 2)).toEqual({ section: 3, block: 0, offset: 2 });
    expect(locatorIn(3, blocks, 4)).toEqual({ section: 3, block: 2, offset: 0 });
    expect(locatorIn(3, blocks, 99)).toEqual({ section: 3, block: 2, offset: 5 });
  });

  it("goes from progress to a position and back", () => {
    const sections = [10, 10];
    const { section, chars } = sectionAt(sections, 0.85);
    const locator = locatorIn(section, blocks, chars);
    expect(progressAt(sections, locator, blocks)).toBeCloseTo(0.85);
  });
});

describe("encodeLocator / decodeLocator", () => {
  it("round-trips and rejects garbage", () => {
    const l = { section: 4, block: 12, offset: 7 };
    expect(decodeLocator(encodeLocator(l))).toEqual(l);
    expect(decodeLocator("x")).toBeUndefined();
    expect(decodeLocator(undefined)).toBeUndefined();
  });
});

describe("chapterProgress", () => {
  const at = (section: number) => ({ title: "", depth: 0, locator: { section, block: 0, offset: 0 } });
  const toc = [at(0), at(2), at(2), at(3)];
  const chars = [100, 100, 100, 100];

  it("measures within the chapter's sections", () => {
    expect(chapterProgress(toc, chars, 0, 0.25)).toBe(0.5);
    expect(chapterProgress(toc, chars, 3, 0.875)).toBe(0.5);
    expect(chapterProgress(toc, chars, 0, 0.9)).toBe(1);
  });

  it("can't tell for a chapter that shares its section with the next", () => {
    expect(chapterProgress(toc, chars, 1, 0.6)).toBeUndefined();
  });
});

describe("pageIn", () => {
  const counts = [3, 1, 5];
  it("finds the section and the page within it", () => {
    expect(pageIn(counts, 1)).toEqual({ section: 0, index: 0 });
    expect(pageIn(counts, 3)).toEqual({ section: 0, index: 2 });
    expect(pageIn(counts, 4)).toEqual({ section: 1, index: 0 });
    expect(pageIn(counts, 9)).toEqual({ section: 2, index: 4 });
  });

  it("knows nothing past the pages counted so far", () => {
    expect(pageIn(counts, 10)).toBeUndefined();
    expect(pageIn([], 1)).toBeUndefined();
  });
});
