import { searchKey } from "./dictionary";
import { EXAM_VERSION } from "./examVersion";

export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
export type ExamKit = "core" | "ext" | "pv" | "prep" | "conj";

export interface ExamSense {
  pos: string;
  tr: string;
  example: string;
  synonyms: string[];
}

export interface ExamEntry {
  word: string;
  kits: ExamKit[];
  level?: CefrLevel | undefined;
  papers?: number | undefined;
  asked?: number | undefined;
  offered?: number | undefined;
  senses: ExamSense[];
  note?: string | undefined;
  pattern?: string | undefined;
  eq?: string | undefined;
  family: string[];
}

export interface ExamIndex {
  version: string;
  count: number;
  cefrCount: number;
  shards: string[];
  words: string[];
}

export interface RawExamEntry {
  w?: string;
  k?: ExamKit[];
  l?: CefrLevel;
  p?: number;
  a?: number;
  o?: number;
  s?: [pos: string, tr: string, example: string, synonyms?: string[]][];
  n?: string;
  pt?: string;
  eq?: string;
  f?: string[];
}

const BASE = `/exam/${EXAM_VERSION}`;

export const examShardOf = (key: string): string => {
  const c = key[0] ?? "";
  return c >= "a" && c <= "z" ? c : "_";
};

export function parseExamEntry(key: string, raw: RawExamEntry): ExamEntry {
  const senses: ExamSense[] = (raw.s ?? []).map(([pos, tr, example, synonyms]) => ({
    pos,
    tr,
    example,
    synonyms: synonyms ?? [],
  }));
  return {
    word: raw.w ?? key,
    kits: raw.k ?? [],
    ...(raw.l && { level: raw.l }),
    ...(raw.p && { papers: raw.p }),
    ...(raw.a && { asked: raw.a }),
    ...(raw.o && { offered: raw.o }),
    senses,
    ...(raw.n && { note: raw.n }),
    ...(raw.pt && { pattern: raw.pt }),
    ...(raw.eq && { eq: raw.eq }),
    family: raw.f ?? [],
  };
}

export function examParts(sentence: string): { text: string; bold: boolean; start: number }[] {
  const out: { text: string; bold: boolean; start: number }[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  for (const match of sentence.matchAll(re)) {
    const start = match.index ?? 0;
    if (start > last) out.push({ text: sentence.slice(last, start), bold: false, start: last });
    if (match[1]) out.push({ text: match[1], bold: true, start });
    last = start + match[0].length;
  }
  if (last < sentence.length) out.push({ text: sentence.slice(last), bold: false, start: last });
  return out;
}

export const stripBold = (sentence: string) => sentence.replace(/\*\*([^*]+)\*\*/g, "$1");

const KIT_URLS: Readonly<Record<ExamKit, string>> = {
  core: "https://englishafl.site/sayfalar/ydt-kelime-listesi/",
  ext: "https://englishafl.site/sayfalar/ydt-kelime-listesi/",
  pv: "https://englishafl.site/sayfalar/ydt-phrasal-verb-listesi/",
  prep: "https://englishafl.site/sayfalar/ydt-preposition-listesi/",
  conj: "https://englishafl.site/sayfalar/ydt-baglaclar-listesi/",
};

export function examKitUrl(kits: readonly ExamKit[]): { url: string; kit: ExamKit } {
  const kit: ExamKit = kits.find((k) => k === "pv" || k === "prep" || k === "conj") ?? kits[0] ?? "core";
  return { kit, url: KIT_URLS[kit] };
}

export function examPromptContext(entry: ExamEntry): string {
  const lines: string[] = [];
  const meta: string[] = [];
  if (entry.level) meta.push(`CEFR ${entry.level}`);
  if (entry.papers) meta.push(`${entry.papers}/28 OSYM YDT/YDS papers`);
  if (entry.asked) meta.push(`tested ${entry.asked}x`);
  if (meta.length > 0) lines.push(`Corpus: ${meta.join(", ")}.`);
  const meanings = entry.senses.slice(0, 3).map((s) => (s.pos ? `${s.tr} (${s.pos})` : s.tr));
  if (meanings.length > 0) lines.push(`Exam meanings: ${meanings.join("; ")}.`);
  if (entry.eq) lines.push(`One-word equivalent: ${entry.eq}.`);
  if (entry.pattern) lines.push(`Pattern: ${entry.pattern}.`);
  if (entry.note) lines.push(`Exam note: ${entry.note}`);
  return lines.join(" ").slice(0, 600);
}

const shardCache = new Map<string, Promise<Record<string, RawExamEntry> | null>>();
let cefrCache: Promise<Record<string, CefrLevel>> | null = null;
let indexCache: Promise<ExamIndex> | null = null;

export function loadExamIndex(): Promise<ExamIndex> {
  if (!indexCache) {
    indexCache = fetch(`${BASE}/index.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`exam index: ${res.status}`);
        return res.json() as Promise<ExamIndex>;
      })
      .catch((error: unknown) => {
        indexCache = null;
        throw error;
      });
  }
  return indexCache;
}

function loadExamShard(shard: string): Promise<Record<string, RawExamEntry> | null> {
  let promise = shardCache.get(shard);
  if (!promise) {
    promise = fetch(`${BASE}/${shard}.json`)
      .then((res) => {
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`exam ${shard}: ${res.status}`);
        return res.json() as Promise<Record<string, RawExamEntry>>;
      })
      .catch((error: unknown) => {
        shardCache.delete(shard);
        throw error;
      });
    shardCache.set(shard, promise);
  }
  return promise;
}

export async function loadExam(word: string): Promise<ExamEntry | null> {
  const key = searchKey(word);
  if (!key) return null;
  const shard = await loadExamShard(examShardOf(key));
  const raw = shard?.[key];
  return raw ? parseExamEntry(key, raw) : null;
}

export async function loadCefr(word: string): Promise<CefrLevel | null> {
  const key = searchKey(word);
  if (!key) return null;
  if (!cefrCache) {
    cefrCache = fetch(`${BASE}/cefr.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`cefr: ${res.status}`);
        return res.json() as Promise<Record<string, CefrLevel>>;
      })
      .catch((error: unknown) => {
        cefrCache = null;
        throw error;
      });
  }
  const map = await cefrCache;
  return map[key] ?? null;
}

export async function examFiles(): Promise<string[]> {
  const index = await loadExamIndex();
  return [`${BASE}/index.json`, `${BASE}/cefr.json`, ...index.shards.map((s) => `${BASE}/${s}.json`)];
}
