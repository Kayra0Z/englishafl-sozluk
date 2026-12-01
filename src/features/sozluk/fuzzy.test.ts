import { describe, expect, it } from "vitest";
import { closestWords, editDistance, parseFuzzyIndex } from "./fuzzy";

describe("editDistance", () => {
  it("counts insertions, deletions, substitutions and adjacent swaps as one edit", () => {
    expect(editDistance("recieve", "receive", 2)).toBe(1);
    expect(editDistance("teh", "the", 2)).toBe(1);
    expect(editDistance("kitten", "sitting", 3)).toBe(3);
    expect(editDistance("abc", "abc", 2)).toBe(0);
  });

  it("stops early past the limit", () => {
    expect(editDistance("abcdef", "uvwxyz", 2)).toBe(3);
    expect(editDistance("a", "abcd", 2)).toBe(3);
  });
});

describe("closestWords", () => {
  const index = parseFuzzyIndex("there 66\nthese 61\nthree 58\nreceive 49\nrecite 33\n");

  it("suggests the nearest, most frequent words", () => {
    expect(closestWords(index, "recieve")[0]).toBe("receive");
    expect(closestWords(index, "thier")).toEqual(["there", "three"]);
  });

  it("allows only one edit for short words, and none for non-words", () => {
    expect(closestWords(parseFuzzyIndex("cat 50\ncoat 45\n"), "cxt")).toEqual(["cat"]);
    expect(closestWords(index, "a1")).toEqual([]);
  });
});
