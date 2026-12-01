import { describe, expect, it } from "vitest";
import { fileNameFor, parseWordList, toTsv } from "./listFile";

describe("parseWordList", () => {
  it("reads one word per line with an optional note after a tab", () => {
    expect(parseWordList("abate\ncandid\tdürüst\r\n  give   up \n")).toEqual([
      { word: "abate" },
      { word: "candid", note: "dürüst" },
      { word: "give up" },
    ]);
  });

  it("drops list markers, repeats and lines that aren't words", () => {
    expect(parseWordList("1. abate\n- candid\nAbate\n\n123\n---")).toEqual([{ word: "abate" }, { word: "candid" }]);
  });
});

describe("toTsv", () => {
  it("keeps each row on one line", () => {
    expect(toTsv([["run", "koşmak", "a\tb\nc", undefined]])).toBe("run\tkoşmak\ta b c\t");
  });
});

describe("fileNameFor", () => {
  it("makes a safe file name", () => {
    expect(fileNameFor("YDS: Fiiller / 1")).toBe("yds-fiiller-1.tsv");
    expect(fileNameFor("  ")).toBe("liste.tsv");
  });
});
