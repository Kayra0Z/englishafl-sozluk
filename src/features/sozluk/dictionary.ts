import { activeMode, hasFeature, type Mode } from "../../lib/modes";
import { type ModeId, useSettings } from "../../lib/settings";
import { dailyList, loadReadyList, readyListsFor, readyListUrl } from "../listeler/readyLists";
import { CATEGORY_LABELS } from "./categories";
import { DICT_VERSION } from "./dictVersion";
import { EN_DE_VERSION } from "./enDeVersion";
import { EN_EN_VERSION } from "./enEnVersion";
import { ENGLISH_VERSION } from "./englishVersion";
import { examFiles } from "./exam";
import { EXAM_VERSION } from "./examVersion";
import { closestWords, type FuzzyIndex, parseFuzzyIndex } from "./fuzzy";
import { type FormCode, type LemmaLink, ruleCandidates } from "./lemma";

interface Dataset {
  base: string;

  kind: "translations" | "definitions";

  summary: "terms" | "definition";

  key: (text: string) => string;

  reverseKey: (text: string) => string;

  rules: boolean;

  compounds: boolean;
}

type Translation = [tr: string, catIndex: number];

type MeaningRow = [pos: string, definitions: string[][], synonyms?: string[]];

interface RowExtra {
  gb?: string;
  ph?: string[];
  g?: Gender;
  pl?: string;
  gen?: string;
}
type ShardRow = [
  headword: string,
  meanings: Translation[] | MeaningRow[],
  ipa?: string,
  zipf10?: number,
  forms?: [string, string][],
  extra?: RowExtra,
];

type FormRow = [form: string, lemmas: [lemma: string, code: string, spelling?: string][]];
type ReverseRow = [term: string, zipf10: number, words: [word: string, catIndex: number][]];

interface Shard {
  rows: ShardRow[];
  keys: string[];
  forms: FormRow[];
  formKeys: string[];
}

interface ReverseShard {
  rows: ReverseRow[];
  keys: string[];
}

export interface Meta {
  version: string;
  cats: string[];
  count: number;
  shards: string[];
  reverse: string[];
}

export interface Suggestion {
  word: string;
  preview: string;
}

export interface TranslationGroup {
  category: string;
  label: string;
  terms: string[];
}

export interface Meaning {
  partOfSpeech: string;
  definitions: { definition: string; example?: string | undefined }[];
  synonyms: string[];
}

export type Gender = "m" | "f" | "n" | "p";

export interface Noun {
  gender: Gender;
  plural?: string | undefined;
  genitive?: string | undefined;
}

export interface DictionaryEntry {
  word: string;

  ipa?: string | undefined;

  ipaGb?: string | undefined;

  zipf: number;

  groups: TranslationGroup[];

  senses: Meaning[];

  summary: string[];

  inflections: { form: string; code: FormCode; isHeadword: boolean }[];

  lemmas: LemmaLink[];

  inflectedFrom?: { form: string } & LemmaLink;

  phrases?: string[] | undefined;

  noun?: Noun | undefined;

  compound?: { word: string; head: string } | undefined;
}

export interface KnownEntry {
  term: string;
  words: { word: string; label: string }[];
}

export const isCommon = (zipf: number) => zipf >= 4;

export const searchKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

const TR_FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

export const foldTr = (text: string) =>
  text
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("tr")
    .replace(/[çğıöşüâîû]/g, (c) => TR_FOLD[c] ?? c);

const DE_FOLD: Record<string, string> = { ä: "a", ö: "o", ü: "u", ß: "ss" };

export const foldDe = (text: string) => searchKey(text).replace(/[äöüß]/g, (c) => DE_FOLD[c] ?? c);

export const shardOf = (key: string) => `${key}_`.slice(0, 2).replace(/[^a-z0-9]/g, "_");

export const hasTurkishLetters = (text: string) => /[çğıöşüÇĞİÖŞÜ]/.test(text);

const DATASETS: Readonly<Record<ModeId, Dataset>> = {
  "tr-en": {
    base: `/dict/${DICT_VERSION}`,
    kind: "translations",
    summary: "terms",
    key: searchKey,
    reverseKey: foldTr,
    rules: true,
    compounds: false,
  },
  "en-en": {
    base: `/dict/en-en/${EN_EN_VERSION}`,
    kind: "definitions",
    summary: "definition",
    key: searchKey,
    reverseKey: searchKey,
    rules: true,
    compounds: false,
  },
  "en-de": {
    base: `/dict/en-de/${EN_DE_VERSION}`,
    kind: "definitions",
    summary: "terms",
    key: foldDe,
    reverseKey: searchKey,
    rules: false,
    compounds: true,
  },
};

const dataset = (mode: Mode = activeMode()) => DATASETS[mode.id];

export const keyOf = (text: string) => dataset().key(text);

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.json() as Promise<T>;
}

function memo<T>(cache: Map<string, Promise<T>>, key: string, load: () => Promise<T>): Promise<T> {
  let promise = cache.get(key);
  if (!promise) {
    promise = load().catch((error: unknown) => {
      cache.delete(key);
      throw error;
    });
    cache.set(key, promise);
  }
  return promise;
}

const metaCache = new Map<string, Promise<Meta>>();

export const loadMeta = (mode?: Mode) => {
  const { base } = dataset(mode);
  return memo(metaCache, base, () => fetchJson<Meta>(`${base}/meta.json`));
};

const shards = new Map<string, Promise<Shard | null>>();

function loadShard(name: string): Promise<Shard | null> {
  const { base, key } = dataset();
  return memo(shards, `${base}/${name}`, async () => {
    if (!(await loadMeta()).shards.includes(name)) return null;
    const { w, f } = await fetchJson<{ w: ShardRow[]; f: FormRow[] }>(`${base}/s/${name}.json`);
    return { rows: w, keys: w.map(([word]) => key(word)), forms: f, formKeys: f.map(([form]) => form) };
  });
}

const reverseShards = new Map<string, Promise<ReverseShard | null>>();

function loadReverseShard(name: string): Promise<ReverseShard | null> {
  const { base, reverseKey } = dataset();
  return memo(reverseShards, `${base}/${name}`, async () => {
    if (!(await loadMeta()).reverse.includes(name)) return null;
    const rows = await fetchJson<ReverseRow[]>(`${base}/r/${name}.json`);
    return { rows, keys: rows.map(([term]) => reverseKey(term)) };
  });
}

const fuzzyCache = new Map<string, Promise<FuzzyIndex>>();

export const loadFuzzy = () => {
  const { base } = dataset();
  return memo(fuzzyCache, base, async () => {
    const response = await fetch(`${base}/fuzzy.txt`);
    if (!response.ok) throw new Error(`fuzzy.txt: ${response.status}`);
    return parseFuzzyIndex(await response.text());
  });
};

function lowerBound(keys: string[], key: string): number {
  let lo = 0;
  let hi = keys.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((keys[mid] ?? "") < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function prefixRange(keys: string[], prefix: string): number[] {
  const out: number[] = [];
  for (let i = lowerBound(keys, prefix); i < keys.length && keys[i]?.startsWith(prefix); i++) out.push(i);
  return out;
}

const isSpelled = (key: string, spelling: string) => searchKey(spelling) !== key;

function findRow(shard: Shard, key: string, spelling: string): ShardRow | undefined {
  let match: ShardRow | undefined;
  const lower = searchKey(spelling);
  for (let i = lowerBound(shard.keys, key); i < shard.rows.length && shard.keys[i] === key; i++) {
    const row = shard.rows[i];
    if (isSpelled(key, spelling) && row && searchKey(row[0]) !== lower) continue;
    if (!match || row?.[0] === spelling) match = row;
  }
  return match;
}

async function rowFor(word: string): Promise<ShardRow | undefined> {
  const key = keyOf(word);
  const shard = key ? await loadShard(shardOf(key)) : null;
  return shard ? findRow(shard, key, word.trim()) : undefined;
}

async function lemmasOf(word: string, shard: Shard | null, isHeadword = false): Promise<LemmaLink[]> {
  const key = keyOf(word);
  if (shard) {
    const row = shard.forms[lowerBound(shard.formKeys, key)];
    if (row?.[0] === key) {
      const typed = searchKey(word);
      const loose = !isHeadword && !isSpelled(key, word);
      const links = row[1].filter(([, , spelling]) => !spelling || spelling === typed || loose);
      return links.map(([lemma, code]) => ({ lemma, code }));
    }
  }
  const found: LemmaLink[] = [];
  if (!dataset().rules) return found;
  for (const candidate of ruleCandidates(key)) {
    const row = await rowFor(candidate.lemma).catch(() => undefined);
    if (row) found.push({ lemma: row[0], code: candidate.code });
    if (found.length >= 2) break;
  }
  return found;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((s): s is string => typeof s === "string") : [];

export function parseMeanings(value: unknown): Meaning[] {
  return (Array.isArray(value) ? value : []).flatMap((m: unknown) => {
    if (!Array.isArray(m) || typeof m[0] !== "string" || !Array.isArray(m[1])) return [];
    const definitions = (m[1] as unknown[]).flatMap((d) => {
      const [definition, example] = strings(d);
      return definition ? [{ definition, example }] : [];
    });
    return definitions.length > 0 ? [{ partOfSpeech: m[0], definitions, synonyms: strings(m[2]) }] : [];
  });
}

const GENDERS = new Set<string>(["m", "f", "n", "p"]);
const nounOf = (extra: RowExtra | undefined): Noun | undefined =>
  extra?.g && GENDERS.has(extra.g) ? { gender: extra.g, plural: extra.pl, genitive: extra.gen } : undefined;

const SUMMARY_MAX = 90;

export function summarizeSenses(senses: Meaning[], style: "terms" | "definition"): string[] {
  const first = senses[0]?.definitions[0]?.definition;
  if (style === "definition") {
    if (!first) return [];
    if (first.length <= SUMMARY_MAX) return [first];
    const cut = first.slice(0, SUMMARY_MAX);
    return [`${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40))}…`];
  }
  const out: string[] = [];
  for (const { definitions } of senses) {
    for (const { definition } of definitions) {
      const plain = definition.replace(/\s*[([][^)\]]*[)\]]/g, "").trim();
      for (const part of plain.split(/[;,] /)) {
        const gloss = part.trim();
        if (gloss && gloss.length <= 40 && !out.includes(gloss)) out.push(gloss);
        if (out.length >= 6) return out;
      }
    }
  }
  return out.length > 0 ? out : first ? [first] : [];
}

function toEntry(row: ShardRow, cats: string[], lemmas: LemmaLink[]): DictionaryEntry {
  const [word, meanings, ipa, zipf10 = 0, forms = [], extra] = row;
  const ds = dataset();
  const base = {
    word,
    ipa: ipa || undefined,
    zipf: zipf10 / 10,
    inflections: forms.map(([form, code]) => ({ form, code, isHeadword: false })),
    lemmas: lemmas.filter((l) => l.lemma.toLowerCase() !== word.toLowerCase()),
  };
  if (ds.kind === "translations") {
    const translations = meanings as Translation[];
    return {
      ...base,
      groups: groupTranslations(translations, cats),
      senses: [],
      summary: summarize(translations, cats),
    };
  }
  const senses = parseMeanings(meanings);
  return {
    ...base,
    groups: [],
    senses,
    summary: summarizeSenses(senses, ds.summary),
    ipaGb: extra?.gb || undefined,
    phrases: extra?.ph,
    noun: nounOf(extra),
  };
}

function previewOf(row: ShardRow, cats: string[]): string {
  const ds = dataset();
  const summary =
    ds.kind === "translations"
      ? summarize(row[1] as Translation[], cats)
      : summarizeSenses(parseMeanings(row[1]), ds.summary);
  return summary.slice(0, 4).join(", ");
}

export async function lookupBrief(
  word: string,
): Promise<{ summary: string; ipa?: string; ipaGb?: string; zipf: number; noun?: Noun; headword: string } | null> {
  const key = keyOf(word);
  if (!key) return null;
  const [shard, meta] = await Promise.all([loadShard(shardOf(key)), loadMeta()]);
  let row = shard && findRow(shard, key, word.trim());
  if (!row) {
    const [link] = await lemmasOf(word, shard, false);
    if (link) row = await rowFor(link.lemma);
  }
  if (!row) return null;
  const entry = toEntry(row, meta.cats, []);
  return {
    headword: entry.word,
    summary: entry.summary.slice(0, 4).join(", "),
    ...(entry.ipa && { ipa: entry.ipa }),
    ...(entry.ipaGb && { ipaGb: entry.ipaGb }),
    zipf: entry.zipf,
    ...(entry.noun && { noun: entry.noun }),
  };
}

export async function lookup(word: string): Promise<DictionaryEntry | null> {
  const key = keyOf(word);
  if (!key) return null;
  const [shard, meta] = await Promise.all([loadShard(shardOf(key)), loadMeta()]);
  const row = shard && findRow(shard, key, word.trim());
  const lemmas = await lemmasOf(word, shard, row !== undefined && row !== null);
  if (row) return withHeadwordForms(toEntry(row, meta.cats, lemmas));
  for (const link of lemmas) {
    const lemmaRow = await rowFor(link.lemma);
    if (lemmaRow) {
      return withHeadwordForms({ ...toEntry(lemmaRow, meta.cats, []), inflectedFrom: { form: word.trim(), ...link } });
    }
  }

  const [first, ...rest] = key.split(" ");
  if (!first || rest.length === 0) return dataset().compounds ? compoundOf(word.trim()) : null;
  for (const link of await lemmasOf(first, await loadShard(shardOf(first)))) {
    const phraseRow = await rowFor(`${link.lemma} ${rest.join(" ")}`);
    if (phraseRow) {
      const inflectedFrom = { form: word.trim(), lemma: phraseRow[0], code: link.code };
      return withHeadwordForms({ ...toEntry(phraseRow, meta.cats, []), inflectedFrom });
    }
  }
  return null;
}

const MIN_PART = 3;

async function compoundOf(word: string): Promise<DictionaryEntry | null> {
  if (word.length < MIN_PART * 2 || /[\s-]/.test(word)) return null;
  const meta = await loadMeta();
  for (let i = MIN_PART; i <= word.length - MIN_PART; i++) {
    const tail = word.slice(i);
    const spelled = word[0] === word[0]?.toUpperCase() ? tail.charAt(0).toUpperCase() + tail.slice(1) : tail;
    const row = await rowFor(spelled).catch(() => undefined);
    if (row && row[0].length >= MIN_PART) {
      const entry = toEntry(row, meta.cats, []);
      return { ...entry, compound: { word, head: word.slice(0, i) } };
    }
  }
  return null;
}

export async function spellingsOf(words: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  const formsOf = async (word: string) =>
    ((await rowFor(word).catch(() => undefined))?.[4] ?? []).map(([form]) => keyOf(form));
  await Promise.all(
    words.map(async (word) => {
      const key = keyOf(word);
      if (!key) return;
      out.add(key);
      const [first = "", ...rest] = key.split(" ");
      const tail = rest.length > 0 ? ` ${rest.join(" ")}` : "";
      for (const form of await formsOf(tail ? first : key)) out.add(form + tail);
    }),
  );
  return out;
}

async function withHeadwordForms(entry: DictionaryEntry): Promise<DictionaryEntry> {
  const rows = await Promise.all(entry.inflections.map(({ form }) => rowFor(form).catch(() => undefined)));
  return { ...entry, inflections: entry.inflections.map((f, i) => ({ ...f, isHeadword: rows[i] !== undefined })) };
}

export async function lookupKnown(term: string): Promise<KnownEntry | null> {
  const key = dataset().reverseKey(term);
  if (!key) return null;
  const [shard, meta] = await Promise.all([loadReverseShard(shardOf(key)), loadMeta()]);
  if (!shard) return null;
  const matches = prefixRange(shard.keys, key).filter((i) => shard.keys[i] === key);
  const exact = matches.find((i) => shard.rows[i]?.[0] === term.trim()) ?? matches[0];
  const row = exact === undefined ? undefined : shard.rows[exact];
  if (!row) return null;
  const label = (cat: number) => (meta.cats.length > 0 ? categoryLabel(meta.cats[cat] ?? "general") : "");
  return { term: row[0], words: row[2].map(([word, cat]) => ({ word, label: label(cat) })) };
}

export interface SearchResults {
  lemma?: { form: string; preview: string } & LemmaLink;

  learning: Suggestion[];

  known: Suggestion[];

  knownFirst: boolean;
}

const rank = (tier: number, zipf10: number, key: string) => ({ tier, zipf10, key });
const byRank = (a: ReturnType<typeof rank>, b: ReturnType<typeof rank>) =>
  a.tier - b.tier || b.zipf10 - a.zipf10 || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export async function phrasesOf(word: string, limit = 12): Promise<string[]> {
  const key = keyOf(word);
  if (!key || key.includes(" ")) return [];
  const shard = await loadShard(shardOf(key));
  if (!shard) return [];
  const seen = new Set<string>();
  return prefixRange(shard.keys, `${key} `)
    .flatMap((i) => {
      const row = shard.rows[i];
      return row ? [{ phrase: row[0], zipf10: row[3] ?? 0 }] : [];
    })
    .sort((a, b) => b.zipf10 - a.zipf10 || a.phrase.localeCompare(b.phrase))
    .filter(({ phrase }) => {
      const k = phrase.toLowerCase();
      return seen.has(k) ? false : Boolean(seen.add(k));
    })
    .slice(0, limit)
    .map(({ phrase }) => phrase);
}

const PHRASE_PENALTY = 15;

async function searchLearning(key: string, limit: number): Promise<{ results: Suggestion[]; shard: Shard | null }> {
  const [shard, meta] = await Promise.all([loadShard(shardOf(key)), loadMeta()]);
  if (!shard) return { results: [], shard };

  const ranked = prefixRange(shard.keys, key)
    .map((i) => {
      const k = shard.keys[i] ?? "";
      const zipf10 = (shard.rows[i]?.[3] ?? 0) - (/[ -]/.test(k) ? PHRASE_PENALTY : 0);
      return { i, r: rank(k === key ? 0 : 1, zipf10, k) };
    })
    .sort((a, b) => byRank(a.r, b.r))
    .slice(0, limit);
  const results = ranked.flatMap(({ i }) => {
    const row = shard.rows[i];
    return row ? [{ word: row[0], preview: previewOf(row, meta.cats) }] : [];
  });
  return { results, shard };
}

async function searchKnown(query: string, limit: number, exactOnly: boolean): Promise<Suggestion[]> {
  const key = dataset().reverseKey(query);
  const shard = key ? await loadReverseShard(shardOf(key)) : null;
  if (!shard) return [];

  const locale = activeMode().known;
  const typed = query.trim().replace(/\s+/g, " ").toLocaleLowerCase(locale);
  return prefixRange(shard.keys, key)
    .filter((i) => !exactOnly || shard.keys[i] === key)
    .map((i) => {
      const term = shard.rows[i]?.[0].toLocaleLowerCase(locale) ?? "";
      const isExact = shard.keys[i] === key;
      const tier = term === typed ? 0 : term.startsWith(typed) ? 1 : isExact ? 2 : 3;
      return { i, r: rank(tier, shard.rows[i]?.[1] ?? 0, shard.keys[i] ?? "") };
    })
    .sort((a, b) => byRank(a.r, b.r))
    .slice(0, limit)
    .flatMap(({ i }) => {
      const row = shard.rows[i];
      return row
        ? [
            {
              word: row[0],
              preview: row[2]
                .slice(0, 4)
                .map(([w]) => w)
                .join(", "),
            },
          ]
        : [];
    });
}

export async function search(query: string, limit = 40): Promise<SearchResults> {
  const key = keyOf(query);
  if (!key) return { learning: [], known: [], knownFirst: false };
  const knownFirst = hasFeature(activeMode(), "turkish") && hasTurkishLetters(query);
  const [{ results: learning, shard }, exactKnown] = await Promise.all([
    knownFirst ? Promise.resolve({ results: [], shard: null }) : searchLearning(key, limit),
    searchKnown(query, limit, !knownFirst),
  ]);
  const known = knownFirst || learning.length > 0 ? exactKnown : await searchKnown(query, limit, false);

  let lemma: SearchResults["lemma"];
  if (!knownFirst && /^[a-z'’]+$/.test(key)) {
    const [link] = await lemmasOf(query, shard);
    const lemmaRow = link && (await rowFor(link.lemma));
    if (link && lemmaRow) {
      const meta = await loadMeta();
      lemma = { form: key, ...link, preview: previewOf(lemmaRow, meta.cats) };
    }
  }
  return { lemma, learning, known, knownFirst };
}

export async function didYouMean(query: string): Promise<string[]> {
  return closestWords(await loadFuzzy(), keyOf(query));
}

export async function wordOfTheDay(date = new Date()): Promise<DictionaryEntry | null> {
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  const meta = await loadMeta();
  const hash = (n: number) => Math.abs(Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ (n >>> 13));
  const daily = dailyList(activeMode());
  const pool = daily ? await loadReadyList(daily).catch(() => []) : [];

  for (let attempt = 0; attempt < 8 && pool.length > 0; attempt++) {
    const word = pool[hash(day * 31 + attempt) % pool.length];
    const row = word ? await rowFor(word).catch(() => undefined) : undefined;
    if (row) return toEntry(row, meta.cats, []);
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const name = meta.shards[hash(day + attempt) % meta.shards.length];
    const shard = name ? await loadShard(name) : null;

    const pool = shard?.rows.filter((r) => /^[a-z]{4,}$/.test(r[0]) && (r[3] ?? 0) >= 30 && (r[3] ?? 0) <= 45);
    const row = pool?.[hash(day * 31 + attempt) % pool.length];
    if (row) return toEntry(row, meta.cats, []);
  }
  return null;
}

export async function dictionaryFiles(): Promise<string[]> {
  const mode = activeMode();
  const { base } = dataset(mode);
  const [meta, exam] = await Promise.all([
    loadMeta(),
    mode.learning === "en" ? examFiles().catch(() => []) : Promise.resolve([]),
  ]);
  const lists = readyListsFor(mode).map((l) => readyListUrl(l.id));
  return [
    `${base}/meta.json`,
    `${base}/fuzzy.txt`,
    ...meta.shards.map((s) => `${base}/s/${s}.json`),
    ...meta.reverse.map((r) => `${base}/r/${r}.json`),
    ...(hasFeature(mode, "englishPanel") ? meta.shards.map((s) => `/english/${ENGLISH_VERSION}/${s}.json`) : []),
    ...exam,
    ...lists,
  ];
}

export const dictionaryVersion = (mode: Mode = activeMode()) =>
  mode.id === "tr-en"
    ? `${DICT_VERSION}.${ENGLISH_VERSION}.${EXAM_VERSION}`
    : mode.id === "en-en"
      ? `${EN_EN_VERSION}.${EXAM_VERSION}`
      : (dataset(mode).base.split("/").at(-1) ?? "");

export async function downloadDictionary(
  onProgress: (done: number, total: number) => void,
  signal: AbortSignal,
): Promise<void> {
  const files = await dictionaryFiles();
  const queue = [...files];
  let done = 0;
  const worker = async () => {
    for (let url = queue.shift(); url; url = queue.shift()) {
      signal.throwIfAborted();
      const response = await fetch(url, { signal });
      if (!response.ok) {
        if (response.status === 404 && url.startsWith("/english/")) {
          onProgress(++done, files.length);
          continue;
        }
        throw new Error(`${url}: ${response.status}`);
      }
      await response.arrayBuffer();
      onProgress(++done, files.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

const PRIMARY_CATEGORIES = ["common usage", "general"];

function groupTranslations(translations: Translation[], cats: string[]): TranslationGroup[] {
  const byCategory = new Map<string, string[]>();
  for (const [term, catIndex] of translations) {
    const category = cats[catIndex] ?? "general";
    const terms = byCategory.get(category) ?? [];
    if (!terms.includes(term)) terms.push(term);
    byCategory.set(category, terms);
  }

  const rankOf = (c: string) => {
    const i = PRIMARY_CATEGORIES.indexOf(c);
    return i === -1 ? PRIMARY_CATEGORIES.length : i;
  };
  return [...byCategory]
    .map(([category, terms]) => ({ category, label: categoryLabel(category), terms }))
    .sort(
      (a, b) =>
        rankOf(a.category) - rankOf(b.category) ||
        b.terms.length - a.terms.length ||
        a.label.localeCompare(b.label, "tr"),
    );
}

function summarize(translations: Translation[], cats: string[]): string[] {
  const out: string[] = [];
  for (const category of [...PRIMARY_CATEGORIES, null]) {
    for (const [term, catIndex] of translations) {
      const matches = category === null || cats[catIndex] === category;
      if (matches && !out.includes(term)) out.push(term);
      if (out.length >= 6) return out;
    }
  }
  return out;
}

export function categoryLabel(category: string): string {
  const turkish = useSettings.getState().uiLanguage === "tr";
  const label = turkish ? CATEGORY_LABELS[category] : undefined;
  return label ?? category.charAt(0).toLocaleUpperCase(turkish ? "tr" : "en") + category.slice(1);
}

export const ARTICLES: Readonly<Record<Gender, string>> = { m: "der", f: "die", n: "das", p: "die" };

export const withArticle = (word: string, noun: Noun | undefined) => (noun ? `${ARTICLES[noun.gender]} ${word}` : word);
