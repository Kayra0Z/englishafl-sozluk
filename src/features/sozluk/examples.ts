import { activeMode, hasFeature } from "../../lib/modes";
import { searchKey, shardOf } from "./dictionary";

export const EXAMPLES_VERSION = "v1";
const BASE = `/examples/${EXAMPLES_VERSION}`;

export type Example = [english: string, turkish: string];
type ExampleShard = Record<string, Example[]>;

export function pickExamples(shard: ExampleShard | null, word: string): Example[] {
  const rows = shard?.[searchKey(word)];
  return Array.isArray(rows) ? rows.filter((r) => typeof r[0] === "string" && typeof r[1] === "string") : [];
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return (await response.json()) as T;
}

let index: Promise<Set<string>> | undefined;
const shards = new Map<string, Promise<ExampleShard>>();

function retryable<T>(promise: Promise<T>, forget: () => void): Promise<T> {
  promise.catch(forget);
  return promise;
}

export const EXAMPLES_MAX = 4;

export function mergeExamples(groups: readonly Example[][], limit = EXAMPLES_MAX): Example[] {
  const [own = [], ...forms] = groups;
  const out: Example[] = [];
  const seen = new Set<string>();
  const take = (row: Example) => {
    if (out.length < limit && !seen.has(row[0])) {
      seen.add(row[0]);
      out.push(row);
    }
  };

  for (const row of own.slice(0, 2)) take(row);
  const depth = Math.max(0, ...forms.map((f) => f.length));
  for (let i = 0; i < depth; i++) {
    for (const rows of forms) {
      const row = rows[i];
      if (row) take(row);
    }
  }
  for (const row of own.slice(2)) take(row);
  return out;
}

async function loadOne(key: string): Promise<Example[]> {
  index ??= retryable(
    fetchJson<string[]>(`${BASE}/index.json`).then((names) => new Set(names)),
    () => {
      index = undefined;
    },
  );
  const name = shardOf(key);
  if (!(await index).has(name)) return [];
  let shard = shards.get(name);
  if (!shard) {
    shard = retryable(fetchJson<ExampleShard>(`${BASE}/${name}.json`), () => shards.delete(name));
    shards.set(name, shard);
  }
  return pickExamples(await shard, key);
}

export async function loadExamples(word: string, forms: readonly string[] = []): Promise<Example[]> {
  const mode = activeMode();
  const key = searchKey(word);
  if (!key || key.includes(" ") || !hasFeature(mode, "examples")) return [];
  const others = [...new Set(forms.map(searchKey))].filter((f) => f && f !== key && !f.includes(" ")).slice(0, 4);
  const [own, ...rest] = await Promise.allSettled([loadOne(key), ...others.map(loadOne)]);
  if (own?.status === "rejected") throw own.reason;
  const rows = mergeExamples([own?.value ?? [], ...rest.map((r) => (r.status === "fulfilled" ? r.value : []))]);

  return mode.known === "tr" ? rows : rows.map(([english]): Example => [english, ""]);
}
