import { describe, expect, it } from "vitest";
import type { Block } from "./model";
import { findInBlocks, foldForSearch } from "./search";

const p = (text: string): Block => ({ type: "paragraph", runs: [{ text }] });

describe("foldForSearch", () => {
  it("ignores case, accents and İ/ı, keeping the length", () => {
    const text = "İstanbul’da IŞIK Café";
    const folded = foldForSearch(text, "tr");
    expect(folded).toBe("istanbul'da isik cafe");
    expect(folded).toHaveLength(text.length);
    expect(foldForSearch("Istanbul", "en")).toBe("istanbul");
  });
});

describe("findInBlocks", () => {
  it("finds every match with its position and a snippet", () => {
    const blocks = [p("The White Rabbit ran."), { type: "rule" } as Block, p("A rabbit, again: rabbit!")];
    const hits = findInBlocks(blocks, 3, foldForSearch("Rabbit", "en"), "en");
    expect(hits.map((h) => [h.locator.block, h.locator.offset, h.match])).toEqual([
      [0, 10, "Rabbit"],
      [2, 2, "rabbit"],
      [2, 17, "rabbit"],
    ]);
    expect(hits[0]).toMatchObject({ locator: { section: 3 }, before: "The White ", after: " ran." });
  });
});
