import { describe, expect, it } from "vitest";
import { useSettings } from "../../lib/settings";
import {
  foldDe,
  foldTr,
  hasTurkishLetters,
  lookup,
  search,
  searchKey,
  shardOf,
  summarizeSenses,
  withArticle,
} from "./dictionary";

describe("searchKey", () => {
  it("lowercases, trims and collapses whitespace", () => {
    expect(searchKey("  Run   Away ")).toBe("run away");
    expect(searchKey("\tLook\nup")).toBe("look up");
  });
});

describe("foldTr", () => {
  it("lowercases the Turkish way and folds to ASCII", () => {
    expect(foldTr("Koşmak")).toBe("kosmak");
    expect(foldTr("IŞIK")).toBe("isik");
    expect(foldTr("İstanbul")).toBe("istanbul");
    expect(foldTr("  çğıöşü  âîû ")).toBe("cgiosu aiu");
  });
});

describe("shardOf", () => {
  it("uses the first two characters", () => {
    expect(shardOf("run")).toBe("ru");
    expect(shardOf("be")).toBe("be");
  });

  it("pads one-letter keys and maps non [a-z0-9] characters to _", () => {
    expect(shardOf("a")).toBe("a_");
    expect(shardOf("a bit")).toBe("a_");
    expect(shardOf("éclair")).toBe("_c");
    expect(shardOf("'tis")).toBe("_t");
  });
});

describe("hasTurkishLetters", () => {
  it("is true only for letters English doesn't have", () => {
    expect(hasTurkishLetters("koşmak")).toBe(true);
    expect(hasTurkishLetters("ılık")).toBe(true);
    expect(hasTurkishLetters("kosmak")).toBe(false);
    expect(hasTurkishLetters("Island")).toBe(false);
  });
});

describe("German (English → Deutsch)", () => {
  const meta = { version: "t", cats: [], count: 4, shards: ["ha", "ki", "tu"], reverse: ["ch"] };
  const files: Record<string, unknown> = {
    "meta.json": meta,
    "s/ha.json": {
      w: [
        ["Haus", [["noun", [["house, building"]], []]], "haʊ̯s", 60, [["Häuser", "n.pl"]], { g: "n", pl: "Häuser" }],
        ["Hauser", [["noun", [["housekeeper"]], []]], "", 32],
      ],
      f: [["hauser", [["Haus", "n.pl", "häuser"]]]],
    },
    "s/ki.json": { w: [["Kind", [["noun", [["kid; child (young person)"]], []]], "kɪnt", 59, [], { g: "n" }]], f: [] },
    "s/tu.json": { w: [["Tür", [["noun", [["door"]], []]], "tyːɐ̯", 55, [], { g: "f", pl: "Türen" }]], f: [] },
    "r/ch.json": [["child", 59, [["Kind", 0]]]],
  };
  const stubFetch = () => {
    globalThis.fetch = (async (url: string) => {
      const name = Object.keys(files).find((f) => String(url).endsWith(`/${f}`));
      return name ? new Response(JSON.stringify(files[name]), { status: 200 }) : new Response("", { status: 404 });
    }) as typeof fetch;
  };

  it("folds umlauts and ß for keys only", () => {
    expect(foldDe(" Straße ")).toBe("strasse");
    expect(foldDe("Über")).toBe("uber");
  });

  it("tells Häuser (plural of Haus) from Hauser, and finds both typed without umlauts", async () => {
    useSettings.setState({ mode: "en-de" });
    stubFetch();
    expect((await lookup("Häuser"))?.inflectedFrom).toMatchObject({ lemma: "Haus", code: "n.pl" });
    expect((await lookup("Hauser"))?.word).toBe("Hauser");
    const house = await lookup("Haus");
    expect(house?.noun).toEqual({ gender: "n", plural: "Häuser", genitive: undefined });
    expect(withArticle("Haus", house?.noun)).toBe("das Haus");
    expect((await lookup("kind"))?.summary).toEqual(["kid", "child"]);
  });

  it("looks a compound up by its last part", async () => {
    useSettings.setState({ mode: "en-de" });
    stubFetch();
    const door = await lookup("Haustür");
    expect(door?.word).toBe("Tür");
    expect(door?.compound).toEqual({ word: "Haustür", head: "Haus" });
    expect(await lookup("Xyzzyq")).toBeNull();
  });

  it("searches English words for German ones", async () => {
    useSettings.setState({ mode: "en-de" });
    stubFetch();
    const results = await search("child");
    expect(results.known).toEqual([{ word: "child", preview: "Kind" }]);
    expect(results.knownFirst).toBe(false);
    useSettings.setState({ mode: "tr-en" });
  });
});

describe("summarizeSenses", () => {
  const senses = [
    {
      partOfSpeech: "noun",
      definitions: [{ definition: "a domesticated carnivorous mammal (Canis familiaris)" }],
      synonyms: [],
    },
  ];
  it("keeps one definition for English → English, cut at a word", () => {
    const long = [{ ...senses[0], definitions: [{ definition: "word ".repeat(30).trim() }] }] as typeof senses;
    expect(summarizeSenses(senses, "definition")).toEqual(["a domesticated carnivorous mammal (Canis familiaris)"]);
    expect(summarizeSenses(long, "definition")[0]?.endsWith("…")).toBe(true);
  });
  it("takes short glosses before a parenthesis or semicolon", () => {
    expect(summarizeSenses(senses, "terms")).toEqual(["a domesticated carnivorous mammal"]);
  });
});
