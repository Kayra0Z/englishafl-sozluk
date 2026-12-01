import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "vitest";

it("v1 → v2 keeps every list, entry and history item", async () => {
  const v1 = new Dexie("dilsozluk");
  v1.version(1).stores({
    lists: "++id, updatedAt",
    entries: "++id, &[listId+word], listId, word, addedAt",
    history: "word, at",
  });
  await v1.open();
  await v1.table("lists").bulkAdd([
    { id: 1, name: "Kaydedilenler", builtIn: 1, createdAt: 100, updatedAt: 500 },
    { id: 2, name: "YDS", createdAt: 200, updatedAt: 300 },
  ]);
  await v1.table("entries").bulkAdd([
    { listId: 1, word: "run", addedAt: 150 },
    { listId: 2, word: "abate", addedAt: 250 },
    { listId: 2, word: "candid", addedAt: 260 },
  ]);
  await v1.table("history").bulkAdd([{ word: "run", at: 400 }]);
  v1.close();

  const { db } = await import("./db");

  expect(await db.lists.orderBy("position").toArray()).toEqual([
    { id: 1, kind: "saved", name: "Kaydedilenler", position: 0, sort: "added", createdAt: 100, updatedAt: 500 },
    { id: 2, kind: "user", name: "YDS", position: 200, sort: "added", createdAt: 200, updatedAt: 300 },
  ]);
  const entries = await db.entries.toArray();
  expect(entries.map((e) => [e.listId, e.word, e.addedAt, e.position])).toEqual([
    [1, "run", 150, 150],
    [2, "abate", 250, 250],
    [2, "candid", 260, 260],
  ]);

  expect(await db.entries.where("listId").equals(2).count()).toBe(2);
  expect(await db.entries.where({ listId: 1, word: "run" }).count()).toBe(1);
  expect(await db.history.toArray()).toEqual([{ word: "run", at: 400 }]);
  expect(await db.cards.count()).toBe(0);
});

it("keeps English in the database every device already has, and German apart", async () => {
  const { db, userDatabaseName } = await import("./db");
  expect(userDatabaseName("en")).toBe("dilsozluk");
  expect(db.name).toBe("dilsozluk");
  expect(userDatabaseName("de")).toBe("dilsozluk-de");
});
