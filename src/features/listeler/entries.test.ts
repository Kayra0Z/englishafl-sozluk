import { describe, expect, it } from "vitest";
import type { Card, ListEntry } from "../../lib/db";
import { matchesQuery, positionAt, progressOf, shownSort, sortEntries, sortsFor, type WordInfo } from "./entries";

const entry = (id: number, word: string, addedAt: number, position = addedAt, note?: string): ListEntry => ({
  id,
  listId: 2,
  word,
  addedAt,
  position,
  ...(note && { note }),
});
const card = (word: string, difficulty: number, lastReview: number, reps = 1): Card => ({
  id: 0,
  word,
  due: 0,
  state: 2,
  stability: 1,
  difficulty,
  reps,
  lapses: 0,
  lastReview,
});

const entries = [entry(1, "run", 100, 3), entry(2, "abaca", 300, 1), entry(3, "The", 200, 2), entry(4, "Zebra", 50, 4)];
const info = new Map<string, WordInfo>([
  ["run", { summary: "koşmak", zipf: 5.5 }],
  ["abaca", { summary: "manila keneviri", zipf: 1.5 }],
  ["The", { summary: "belirli tanımlık", zipf: 7.7 }],
]);
const cards = new Map([
  ["run", card("run", 3, 1000)],
  ["abaca", card("abaca", 8, 500)],
  ["Zebra", card("Zebra", 9, 0, 0)],
]);
const words = (sorted: ListEntry[]) => sorted.map((e) => e.word);

describe("sortEntries", () => {
  it("sorts by date added (newest first), the alphabet and the manual order", () => {
    expect(words(sortEntries(entries, "added", info, cards))).toEqual(["abaca", "The", "run", "Zebra"]);
    expect(words(sortEntries(entries, "alpha", info, cards))).toEqual(["abaca", "run", "The", "Zebra"]);
    expect(words(sortEntries(entries, "manual", info, cards))).toEqual(["abaca", "The", "run", "Zebra"]);
  });

  it("puts common words first, unknown ones last", () => {
    expect(words(sortEntries(entries, "frequency", info, cards))).toEqual(["The", "run", "abaca", "Zebra"]);
  });

  it("puts the hardest studied words first and the last studied first; unstudied words go last", () => {
    expect(words(sortEntries(entries, "difficulty", info, cards))).toEqual(["abaca", "run", "The", "Zebra"]);
    expect(words(sortEntries(entries, "studied", info, cards))).toEqual(["run", "abaca", "The", "Zebra"]);
  });

  it("doesn't change the input", () => {
    const before = words(entries);
    sortEntries(entries, "alpha", info, cards);
    expect(words(entries)).toEqual(before);
  });
});

describe("sortsFor / shownSort", () => {
  it("offers the study sorts only once words were studied", () => {
    expect(sortsFor(false).map((s) => s.value)).toEqual(["added", "alpha", "frequency", "manual"]);
    expect(sortsFor(true)).toHaveLength(6);
    expect(shownSort("difficulty", false)).toBe("added");
    expect(shownSort("difficulty", true)).toBe("difficulty");
    expect(shownSort("manual", false)).toBe("manual");
  });
});

describe("matchesQuery", () => {
  it("finds the word, its meanings and its note, ignoring case and Turkish accents", () => {
    const withNote = entry(5, "Thorough", 1, 1, "Sınavda çıktı");
    expect(matchesQuery(withNote, "eksiksiz, titiz", "thor")).toBe(true);
    expect(matchesQuery(withNote, "eksiksiz, titiz", "TİTİZ")).toBe(true);
    expect(matchesQuery(withNote, "eksiksiz, titiz", "sinavda cikti")).toBe(true);
    expect(matchesQuery(withNote, undefined, "koş")).toBe(false);
    expect(matchesQuery(withNote, undefined, "  ")).toBe(true);
  });
});

describe("positionAt", () => {
  it("goes halfway between neighbors, or one past an end", () => {
    expect(positionAt([10, 20, 30], 1)).toBe(15);
    expect(positionAt([10, 20, 30], 0)).toBe(9);
    expect(positionAt([10, 20, 30], 3)).toBe(31);
    expect(positionAt([], 0)).toBe(0);
  });

  it("asks for renumbering when the neighbors are too close", () => {
    expect(positionAt([1, 1 + 1e-9], 1)).toBeNull();
  });
});

describe("list progress", () => {
  it("counts each word once as new, learning or known", () => {
    const cards = new Map([
      ["abate", { state: 2 as const, stability: 30 }],
      ["candid", { state: 2 as const, stability: 5 }],
      ["dwell", { state: 1 as const, stability: 0.5 }],
      ["eager", { state: 0 as const, stability: 0 }],
    ]);
    expect(progressOf(["abate", "candid", "dwell", "eager", "fable", "fable"], cards)).toEqual({
      fresh: 2,
      learning: 2,
      known: 1,
    });
  });
});
