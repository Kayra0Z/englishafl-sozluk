import { describe, expect, it } from "vitest";
import { cleanName, collectionsOf, isIn, renamed, toggled } from "./collections";

describe("collections", () => {
  it("lists each collection once with its count, whatever its case, alphabetically", () => {
    const books = [{ collections: ["Romanlar", "Okul"] }, { collections: ["romanlar"] }, {}];
    expect(collectionsOf(books)).toEqual([
      { name: "Okul", count: 1 },
      { name: "Romanlar", count: 2 },
    ]);
  });

  it("adds a collection once and removes it, dropping the field when empty", () => {
    expect(toggled(undefined, "  Yaz   okumaları ", true)).toEqual(["Yaz okumaları"]);
    expect(toggled(["Okul"], "okul", true)).toEqual(["okul"]);
    expect(toggled(["Okul"], "OKUL", false)).toBeUndefined();
  });

  it("finds a book in a collection with Turkish letters in any case", () => {
    expect(isIn({ collections: ["İngilizce"] }, "ingilizce")).toBe(true);
    expect(isIn({}, "Okul")).toBe(false);
  });

  it("renames, merging into a collection the book is already in", () => {
    expect(renamed(["Okul", "Roman"], "Okul", "Ders")).toEqual(["Roman", "Ders"]);
    expect(renamed(["Okul", "Ders"], "Okul", "Ders")).toEqual(["Ders"]);
    expect(renamed(["Roman"], "Okul", "Ders")).toEqual(["Roman"]);
  });

  it("keeps names short", () => {
    expect(cleanName("a".repeat(60))).toHaveLength(40);
  });
});
