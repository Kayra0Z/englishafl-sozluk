import { MODES } from "../../lib/modes";
import { loadMeta, type Meaning, parseMeanings, searchKey, shardOf } from "./dictionary";
import { ENGLISH_VERSION } from "./englishVersion";

const BASE = `/english/${ENGLISH_VERSION}`;

export type EnglishMeaning = Meaning;

export interface EnglishEntry {
  ipaGb: string;
  meanings: EnglishMeaning[];

  phrases: string[];
}

export function pickEnglish(shard: unknown, word: string): EnglishEntry | null {
  if (!shard || typeof shard !== "object") return null;
  const row: unknown = (shard as Record<string, unknown>)[searchKey(word)];
  if (!Array.isArray(row)) return null;
  const [ipa, meanings, phrases] = row as unknown[];
  return {
    ipaGb: typeof ipa === "string" ? ipa : "",
    meanings: parseMeanings(meanings),
    phrases: Array.isArray(phrases) ? phrases.filter((p): p is string => typeof p === "string") : [],
  };
}

const shards = new Map<string, Promise<unknown>>();

function loadShard(name: string): Promise<unknown> {
  let promise = shards.get(name);
  if (!promise) {
    promise = fetch(`${BASE}/${name}.json`).then((response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`english ${name}: ${response.status}`);
      if (!response.headers.get("content-type")?.includes("json")) return null;
      return response.json() as Promise<unknown>;
    });
    promise.catch(() => shards.delete(name));
    shards.set(name, promise);
  }
  return promise;
}

export async function loadEnglish(word: string): Promise<EnglishEntry | null> {
  const key = searchKey(word);
  if (!key) return null;
  const name = shardOf(key);
  const meta = await loadMeta(MODES["tr-en"]);
  if (!meta.shards.includes(name)) return null;
  return pickEnglish(await loadShard(name), key);
}
