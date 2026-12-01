import { DICT_VERSION } from "../src/features/sozluk/dictVersion.js";
import { ENGLISH_VERSION } from "../src/features/sozluk/englishVersion.js";
import { EXAM_VERSION } from "../src/features/sozluk/examVersion.js";
import {
  examShardOf,
  findRow,
  formsOf,
  lemmaOf,
  pickEnglish,
  pickExam,
  pickExamples,
  type Row,
  render,
  type Shard,
  searchKey,
  shardOf,
  shellOf,
  wordPage,
} from "./_word.js";

export const EXAMPLES_VERSION = "v1";

export const files = { fetch: (url: string) => fetch(url) };

const kept = new Map<string, Promise<unknown>>();
const shardCache = new Map<string, Promise<unknown>>();
const MAX_SHARDS = 40;

async function get(url: string, as: "json" | "text"): Promise<unknown> {
  const response = await files.fetch(url);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return as === "json" ? response.json() : response.text();
}

function keep(url: string, as: "json" | "text"): Promise<unknown> {
  let promise = kept.get(url);
  if (!promise) {
    promise = get(url, as);
    promise.catch(() => kept.delete(url));
    kept.set(url, promise);
  }
  return promise;
}

function getCachedShard(url: string): Promise<unknown> {
  const existing = shardCache.get(url);
  if (existing) {
    shardCache.delete(url);
    shardCache.set(url, existing);
    return existing;
  }
  const promise = get(url, "json");
  promise.catch(() => shardCache.delete(url));
  shardCache.set(url, promise);
  if (shardCache.size > MAX_SHARDS) {
    const oldest = shardCache.keys().next().value;
    if (oldest) shardCache.delete(oldest);
  }
  return promise;
}

export const forgetFiles = () => {
  kept.clear();
  shardCache.clear();
};

const DAY = 86_400;
const html = (body: string, status: number, cdnSeconds: number) =>
  new Response(body, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",

      "cache-control": `public, max-age=0, s-maxage=${cdnSeconds}, stale-while-revalidate=${7 * DAY}`,
    },
  });

export function wordOf(url: URL): string {
  const raw = url.searchParams.get("w") ?? /\/sozluk\/kelime\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? "";
  if (url.searchParams.has("w")) return raw.trim();
  try {
    return decodeURIComponent(raw).trim();
  } catch {
    return raw.trim();
  }
}

interface Meta {
  cats: string[];
  shards: string[];
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const origin = url.origin;
  const dict = `${origin}/dict/${DICT_VERSION}`;

  let template: string;
  try {
    const text = await keep(`${origin}/index.html`, "text");
    if (typeof text !== "string") throw new Error("index.html is missing");
    template = shellOf(text);
  } catch {
    return new Response("Sayfa şu an açılamıyor. Biraz sonra yeniden deneyin.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "retry-after": "30" },
    });
  }

  try {
    const word = wordOf(url);
    const meta = (await keep(`${dict}/meta.json`, "json")) as Meta | null;
    const shardFor = async (w: string): Promise<{ name: string; shard: Shard } | null> => {
      const key = searchKey(w);
      const name = shardOf(key);
      if (!key || !meta?.shards.includes(name)) return null;
      const shard = (await getCachedShard(`${dict}/s/${name}.json`)) as Shard | null;
      return shard ? { name, shard } : null;
    };

    let found = word && word.length <= 100 ? await shardFor(word) : null;
    let hit = found && findRow(found.shard, word);
    let form: string | undefined;
    if (found && !hit) {
      const lemma = lemmaOf(found.shard, word);
      found = lemma ? await shardFor(lemma) : null;
      hit = lemma && found ? findRow(found.shard, lemma) : null;
      form = word;
    }
    if (!meta || !found || !hit) return html(template, 404, DAY);

    const row: Row = hit.row;
    const { name } = found;
    const headKey = searchKey(row[0]);
    const [english, examplesIndex, examIndex, cefrMap] = await Promise.all([
      getCachedShard(`${origin}/english/${ENGLISH_VERSION}/${name}.json`).catch(() => null),
      keep(`${origin}/examples/${EXAMPLES_VERSION}/index.json`, "json").catch(() => null),
      keep(`${origin}/exam/${EXAM_VERSION}/index.json`, "json").catch(() => null),
      keep(`${origin}/exam/${EXAM_VERSION}/cefr.json`, "json").catch(() => null),
    ]);

    const examWords = (examIndex as { words?: unknown } | null)?.words;
    const isExamWord = Array.isArray(examWords)
      ? examWords.some((w) => typeof w === "string" && searchKey(w) === headKey)
      : undefined;
    const examShard = isExamWord
      ? await getCachedShard(`${origin}/exam/${EXAM_VERSION}/${examShardOf(headKey)}.json`).catch(() => undefined)
      : null;
    const hasExamples = Array.isArray(examplesIndex) && examplesIndex.includes(name);
    const exampleShard = hasExamples
      ? await getCachedShard(`${origin}/examples/${EXAMPLES_VERSION}/${name}.json`).catch(() => null)
      : null;
    const exam = isExamWord === undefined || examShard === undefined ? undefined : pickExam(examShard, row[0]);
    const cefr =
      cefrMap && typeof cefrMap === "object"
        ? ((cefrMap as Record<string, unknown>)[headKey] as string | undefined)
        : undefined;

    const page = wordPage({
      row,
      cats: meta.cats,
      form,
      english: pickEnglish(english, row[0]),
      examples: pickExamples(exampleShard, [row[0], ...formsOf(row)]),
      exam,
      cefr: typeof cefr === "string" ? cefr : null,
      preloadShard: `/dict/${DICT_VERSION}/s/${name}.json`,
    });

    return html(render(template, page), 200, exam === undefined ? 60 : 7 * DAY);
  } catch {
    return html(template, 200, 60);
  }
}

export async function HEAD(request: Request): Promise<Response> {
  const response = await GET(request);
  return new Response(null, { status: response.status, headers: response.headers });
}
