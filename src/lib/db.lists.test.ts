import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  copyEntries,
  createList,
  db,
  importReadyList,
  type ListEntry,
  moveEntry,
  recordLookup,
  removeEntries,
  removeList,
  restoreEntries,
  restoreList,
  SAVED_LIST_ID,
  setWordNote,
  toggleInList,
  undoCopy,
} from "./db";

const words = async (listId: number) =>
  (await db.entries.where("[listId+position]").between([listId, 0], [listId, Number.MAX_VALUE]).toArray()).map(
    (e) => e.word,
  );
const entryOf = async (listId: number, word: string) => {
  const entry = await db.entries.where({ listId, word }).first();
  if (!entry) throw new Error(`no ${word}`);
  return entry;
};

let yds: number;
let gre: number;

beforeEach(async () => {
  await db.entries.clear();
  await db.lists.where("id").notEqual(SAVED_LIST_ID).delete();
  yds = await createList("YDS");
  gre = await createList("GRE");
  for (const word of ["abate", "candid", "run"]) await toggleInList(yds, word, { sentence: `A ${word} here.` });
  await toggleInList(gre, "candid");
});

describe("copyEntries", () => {
  it("copies with the note and sentence, skips words the target has, and undoes", async () => {
    const ids = await Promise.all(["abate", "candid"].map(async (w) => (await entryOf(yds, w)).id));
    const result = await copyEntries(ids, gre, false);
    expect(result.skipped).toBe(1);
    expect(result.added.map((e) => e.word)).toEqual(["abate"]);
    expect((await entryOf(gre, "abate")).context?.sentence).toBe("A abate here.");
    expect(await words(yds)).toEqual(["abate", "candid", "run"]);
    await undoCopy(result);
    expect(await words(gre)).toEqual(["candid"]);
  });

  it("moves out of the source (a word the target has too is moved all the same), and undoes", async () => {
    const ids = await Promise.all(["abate", "candid"].map(async (w) => (await entryOf(yds, w)).id));
    const before: ListEntry[] = await db.entries.where("listId").equals(yds).toArray();
    const result = await copyEntries(ids, gre, true);
    expect(await words(yds)).toEqual(["run"]);
    expect(await words(gre)).toEqual(["candid", "abate"]);
    await undoCopy(result);
    expect(await db.entries.where("listId").equals(yds).sortBy("position")).toEqual(
      before.sort((a, b) => a.position - b.position),
    );
    expect(await words(gre)).toEqual(["candid"]);
  });
});

describe("removeEntries / removeList", () => {
  it("puts removed words back as they were", async () => {
    const before = await db.entries.where("listId").equals(yds).toArray();
    const rows = await removeEntries([(await entryOf(yds, "candid")).id]);
    expect(await words(yds)).toEqual(["abate", "run"]);
    await restoreEntries(rows);
    expect(await db.entries.where("listId").equals(yds).toArray()).toEqual(before);
  });

  it("deletes a list with its words and restores both; Kaydedilenler stays", async () => {
    const removed = await removeList(yds);
    expect(await db.lists.get(yds)).toBeUndefined();
    expect(await db.entries.where("listId").equals(yds).count()).toBe(0);
    if (!removed) throw new Error("not removed");
    await restoreList(removed);
    expect(await words(yds)).toEqual(["abate", "candid", "run"]);
    expect(await removeList(SAVED_LIST_ID)).toBeUndefined();
  });
});

describe("moveEntry", () => {
  it("puts a word at a place in the manual order", async () => {
    await moveEntry(yds, (await entryOf(yds, "run")).id, 0);
    expect(await words(yds)).toEqual(["run", "abate", "candid"]);
    await moveEntry(yds, (await entryOf(yds, "run")).id, 1);
    expect(await words(yds)).toEqual(["abate", "run", "candid"]);
    await moveEntry(yds, (await entryOf(yds, "abate")).id, 9);
    expect(await words(yds)).toEqual(["run", "candid", "abate"]);
  });

  it("renumbers when the neighbors are too close", async () => {
    const [a, b] = await Promise.all(["abate", "candid"].map((w) => entryOf(yds, w)));
    if (!a || !b) throw new Error("missing");
    await db.entries.update(b.id, { position: a.position + 1e-9 });
    await moveEntry(yds, (await entryOf(yds, "run")).id, 1);
    expect(await words(yds)).toEqual(["abate", "run", "candid"]);
    expect((await entryOf(yds, "run")).position).toBe(1);
  });
});

describe("word notes and lookup counts", () => {
  it("keeps one note per word across lists, and a new entry starts with it", async () => {
    await setWordNote("candid", "  dürüst, açık sözlü ");
    expect((await entryOf(yds, "candid")).note).toBe("dürüst, açık sözlü");
    expect((await entryOf(gre, "candid")).note).toBe("dürüst, açık sözlü");
    await toggleInList(SAVED_LIST_ID, "candid");
    expect((await entryOf(SAVED_LIST_ID, "candid")).note).toBe("dürüst, açık sözlü");
    await setWordNote("candid", "");
    expect((await entryOf(yds, "candid")).note).toBeUndefined();
  });

  it("imports a hosted list once; a newer version only adds the new words", async () => {
    const url = "/lists/test.txt";
    const first = await importReadyList({ url, version: "1" }, "Hazır", ["abate", "cease"]);
    expect(first).toMatchObject({ added: 2, isNew: true });
    await db.lists.update(first.listId, { name: "Benim adım" });
    await db.entries.update((await entryOf(first.listId, "abate")).id, { note: "azalmak" });

    const again = await importReadyList({ url, version: "2" }, "Hazır", ["abate", "cease", "deter"]);
    expect(again).toEqual({ listId: first.listId, added: 1, isNew: false });
    expect(await words(first.listId)).toEqual(["abate", "cease", "deter"]);
    expect((await entryOf(first.listId, "abate")).note).toBe("azalmak");
    expect(await db.lists.get(first.listId)).toMatchObject({
      kind: "imported",
      name: "Benim adım",
      source: { url, version: "2" },
    });
  });

  it("counts lookups by sitting", async () => {
    await db.history.clear();
    await recordLookup("abate");
    await recordLookup("abate");
    expect((await db.history.get("abate"))?.count).toBe(1);
    await db.history.put({ word: "abate", at: Date.now() - 7 * 3_600_000, count: 1 });
    await recordLookup("abate");
    expect((await db.history.get("abate"))?.count).toBe(2);
    await db.history.put({ word: "run", at: 1 });
    await recordLookup("run");
    expect((await db.history.get("run"))?.count).toBe(2);
  });
});
