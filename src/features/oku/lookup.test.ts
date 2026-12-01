import { describe, expect, it } from "vitest";
import { lookupText, phrasesAround, plainText, sentenceIn, wordCount } from "./lookup";

const sentence = (text: string, offset: number) => {
  const bounds = sentenceIn(text, offset, "en");
  return bounds && text.slice(bounds.start, bounds.end);
};

describe("selection text", () => {
  it("makes one plain line", () => {
    expect(plainText("  It’s­a﻿ —\n test ")).toBe("It'sa — test");
  });

  it("trims punctuation at the edges for the dictionary, keeping inner hyphens and apostrophes", () => {
    expect(lookupText(" “give up,” ")).toBe("give up");
    expect(lookupText("(well-known)")).toBe("well-known");
    expect(lookupText("don’t.")).toBe("don't");
    expect(lookupText("happi")).toBe("happi");
  });

  it("counts words", () => {
    expect(wordCount("look forward to", "en")).toBe(3);
    expect(wordCount("— well-known, isn't it?", "en")).toBe(4);
  });
});

describe("sentenceIn", () => {
  const text = 'Mr. Holmes was late. He said, "I am here." Then he left!';

  it("finds the sentence around an offset, trimmed", () => {
    expect(sentence(text, text.indexOf("said"))).toBe('He said, "I am here."');
    expect(sentence(text, text.length - 1)).toBe("Then he left!");
  });

  it("keeps abbreviations inside their sentence", () => {
    expect(sentence(text, 0)).toBe("Mr. Holmes was late.");
    expect(sentence(text, text.indexOf("Holmes"))).toBe("Mr. Holmes was late.");
    const initials = "It was written by J. R. R. Tolkien in 1937. Few knew.";
    expect(sentence(initials, initials.indexOf("Tolkien"))).toBe("It was written by J. R. R. Tolkien in 1937.");
  });

  it("handles empty text", () => {
    expect(sentenceIn("", 0, "en")).toBeNull();
  });
});

describe("phrasesAround", () => {
  it("offers the word groups around a word, longest first", () => {
    const text = "She gave up the fight.";
    const phrases = phrasesAround(text, text.indexOf("up"), "en");
    expect(phrases[0]).toBe("She gave up the");
    expect(phrases).toContain("gave up");
    expect(phrases).toContain("up the");
    expect(phrases).not.toContain("up");
  });

  it("stops at punctuation and skips groups starting with to", () => {
    const text = "He ran, up and away; we want to go.";
    expect(phrasesAround(text, text.indexOf("up"), "en")).toEqual(["up and away", "up and"]);
    expect(phrasesAround(text, text.indexOf("go"), "en")).toEqual(["we want to go", "want to go"]);
  });
});
