import { describe, expect, it } from "vitest";
import { diff, isCorrect, mistakes, pickWords } from "./spelling";

describe("pickWords", () => {
  it("asks each word once, no more than the round", () => {
    const picked = pickWords(["a", "b", "b", "c", "d"], 3, () => 0.5);
    expect(picked).toHaveLength(3);
    expect(new Set(picked).size).toBe(3);
    expect(pickWords(["a", "b"], 10)).toHaveLength(2);
  });
});

describe("isCorrect", () => {
  it("ignores case, the kind of apostrophe or dash, and extra spaces", () => {
    expect(isCorrect(" Receive ", "receive")).toBe(true);
    expect(isCorrect("don’t", "don't")).toBe(true);
    expect(isCorrect("well–known", "well-known")).toBe(true);
    expect(isCorrect("give  up", "give up")).toBe(true);
    expect(isCorrect("strasse", "Straße")).toBe(true);
    expect(isCorrect("Tuer", "Tür")).toBe(true);
    expect(isCorrect("Tur", "Tür")).toBe(false);
  });

  it("does not forgive a wrong letter", () => {
    expect(isCorrect("recieve", "receive")).toBe(false);
    expect(isCorrect("", "receive")).toBe(false);
  });
});

describe("diff", () => {
  it("marks the letters that the other spelling doesn't have", () => {
    expect(diff("recieve", "receive")).toEqual([
      { text: "rec", isWrong: false },
      { text: "i", isWrong: true },
      { text: "eve", isWrong: false },
    ]);
    expect(diff("receive", "recieve")).toEqual([
      { text: "rec", isWrong: false },
      { text: "e", isWrong: true },
      { text: "ive", isWrong: false },
    ]);
  });

  it("marks a missed letter in the word and nothing in a right answer", () => {
    expect(
      diff("accommodate", "acomodate")
        .filter((p) => p.isWrong)
        .map((p) => p.text),
    ).toEqual(["c", "m"]);
    expect(diff("run", "Run")).toEqual([{ text: "run", isWrong: false }]);
  });
});

describe("mistakes", () => {
  it("keeps the wrong answers", () => {
    expect(
      mistakes([
        { word: "run", typed: "run" },
        { word: "receive", typed: "recieve" },
      ]),
    ).toEqual([{ word: "receive", typed: "recieve" }]);
  });
});
