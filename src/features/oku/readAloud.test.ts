import { describe, expect, it } from "vitest";
import type { Block } from "./model";
import { nextChapterStart, sentencesFrom, sentencesIn, wordAt, wordsIn, wordTimings } from "./readAloud";

const p = (text: string): Block => ({ type: "paragraph", runs: [{ text }] });

describe("sentencesIn", () => {
  it("splits a paragraph into sentences, keeping abbreviations whole", () => {
    const text = "Mr. Holmes sat down. “Well?” he said.  It rained.";
    expect(sentencesIn(text, "en").map(({ start, end }) => text.slice(start, end))).toEqual([
      "Mr. Holmes sat down.",
      "“Well?”",
      "he said.",
      "It rained.",
    ]);
  });
});

describe("sentencesFrom", () => {
  const blocks: Block[] = [
    { type: "heading", level: 2, runs: [{ text: "Chapter I" }] },
    p("One. Two. Three."),
    { type: "rule" },
    { type: "preformatted", text: "code();" },
    p("Four."),
  ];

  it("starts with the sentence around the position and skips blocks that aren't read", () => {
    const out = sentencesFrom(blocks, 3, "en", { block: 1, offset: 6 });
    expect(out.map((s) => s.text)).toEqual(["Two.", "Three.", "Four."]);
    expect(out[0]?.locator).toEqual({ section: 3, block: 1, offset: 5 });
    expect(out[0]?.end).toBe(9);
  });

  it("reads headings", () => {
    expect(sentencesFrom(blocks, 0, "en")[0]?.text).toBe("Chapter I");
  });
});

describe("nextChapterStart", () => {
  const toc = [
    { title: "I", depth: 0, locator: { section: 0, block: 0, offset: 0 } },
    { title: "II", depth: 0, locator: { section: 2, block: 4, offset: 0 } },
  ];

  it("finds the next chapter, or none in the last", () => {
    expect(nextChapterStart(toc, { section: 1, block: 9, offset: 3 })).toEqual(toc[1]?.locator);
    expect(nextChapterStart(toc, { section: 2, block: 4, offset: 0 })).toBeUndefined();
  });
});

describe("word by word", () => {
  const text = "Well, he said. It rained";
  const words = wordsIn(text);

  it("splits a sentence into words that keep their punctuation", () => {
    expect(words.map(({ start, end }) => text.slice(start, end))).toEqual(["Well,", "he", "said.", "It", "rained"]);
  });

  it("finds the word a voice's event names, with or without its length", () => {
    expect(wordAt(words, 6)).toEqual(words[1]);
    expect(wordAt(words, 6, 2)).toEqual(words[1]);
    expect(wordAt(words, 5)).toEqual(words[1]);
  });

  it("times words by length and rests after punctuation, faster at a higher rate", () => {
    const slow = wordTimings(words, text, 1);
    const fast = wordTimings(words, text, 2);
    expect(slow[0]).toBe(0);
    expect(slow).toEqual([...slow].sort((a, b) => a - b));
    const step = (t: number[], i: number) => (t[i + 1] ?? 0) - (t[i] ?? 0);
    expect(step(slow, 2)).toBeGreaterThan(step(slow, 1) + 200);
    expect(fast[4]).toBeLessThan(slow[4] ?? 0);
  });
});
