import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MODES } from "../../lib/modes";
import { dailyList, parseReadyList, READY_LISTS, readyListsFor, readyListUrl } from "./readyLists";

describe("parseReadyList", () => {
  it("keeps the order, drops blank lines and repeats", () => {
    expect(parseReadyList("abandon\r\n\n  per cent \nabandon\ncease\n")).toEqual(["abandon", "per cent", "cease"]);
  });
});

describe("the hosted lists", () => {
  it.each(READY_LISTS)("$id has the words the catalogue promises", (list) => {
    const words = parseReadyList(readFileSync(`public${readyListUrl(list.id)}`, "utf8"));
    expect(words).toHaveLength(list.count);
    expect(words.every((word) => /^[A-Za-z][A-Za-z '-]*$/.test(word))).toBe(true);
  });

  it("includes each English mode's pool of the word of the day", () => {
    for (const mode of [MODES["tr-en"], MODES["en-en"]]) {
      expect(readyListsFor(mode).some((list) => list.id === dailyList(mode))).toBe(true);
    }
  });

  it("offers the exam list only with Türkçe → English, and no lists in German", () => {
    expect(readyListsFor(MODES["tr-en"]).map((l) => l.id)).toContain("ydt");
    expect(readyListsFor(MODES["en-en"]).map((l) => l.id)).not.toContain("ydt");
    expect(readyListsFor(MODES["en-de"])).toEqual([]);
    expect(dailyList(MODES["en-de"])).toBeNull();
  });
});
