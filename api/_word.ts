import { CATEGORY_LABELS } from "../src/features/sozluk/categories.js";

export const SITE = "https://sozluk.englishafl.site";

export const searchKey = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
export const shardOf = (key: string) => `${key}_`.slice(0, 2).replace(/[^a-z0-9]/g, "_");

export const wordPath = (word: string) => `/sozluk/kelime/${encodeURIComponent(word)}`;

export const SITEMAP_MIN_ZIPF10 = 30;

type Translation = [tr: string, catIndex: number];
export type Row = [headword: string, translations: Translation[], ipa?: string, zipf10?: number, forms?: unknown];
type FormRow = [form: string, lemmas: [lemma: string, code: string][]];
export interface Shard {
  w: Row[];
  f: FormRow[];
}

export type Example = [english: string, turkish: string];
interface Sense {
  pos: string;
  definitions: { text: string; example?: string }[];
}
export interface English {
  ipaGb?: string;
  senses: Sense[];
}

export interface SsrExamSense {
  pos: string;
  tr: string;
  example: string;
  synonyms: string[];
}

export interface SsrExam {
  kits: string[];
  level?: string;
  papers?: number;
  asked?: number;
  senses: SsrExamSense[];
  note?: string;
  pattern?: string;
  eq?: string;
  family: string[];
}

export interface WordData {
  row: Row;
  cats: string[];

  form?: string;
  english?: English | null;
  examples: Example[];

  exam?: SsrExam | null;

  cefr?: string | null;

  preloadShard?: string;
}

const isRow = (value: unknown): value is Row =>
  Array.isArray(value) && typeof value[0] === "string" && Array.isArray(value[1]);

export function findRow(shard: Shard, word: string): { row: Row; index: number } | null {
  const key = searchKey(word);
  let found: { row: Row; index: number } | null = null;
  for (const [index, row] of shard.w.entries()) {
    if (!isRow(row) || searchKey(row[0]) !== key) continue;
    if (!found || row[0] === word.trim()) found = { row, index };
  }
  return found;
}

export const lemmaOf = (shard: Shard, word: string): string | undefined => {
  const lemma = shard.f.find((f) => Array.isArray(f) && f[0] === searchKey(word))?.[1]?.[0]?.[0];
  return typeof lemma === "string" ? lemma : undefined;
};

export function pickEnglish(shard: unknown, word: string): English | null {
  if (!shard || typeof shard !== "object") return null;
  const row: unknown = (shard as Record<string, unknown>)[searchKey(word)];
  if (!Array.isArray(row)) return null;
  const senses = (Array.isArray(row[1]) ? row[1] : []).flatMap((m: unknown): Sense[] => {
    if (!Array.isArray(m) || typeof m[0] !== "string" || !Array.isArray(m[1])) return [];
    const definitions = (m[1] as unknown[]).flatMap((d) => {
      if (!Array.isArray(d) || typeof d[0] !== "string") return [];
      return [typeof d[1] === "string" ? { text: d[0], example: d[1] } : { text: d[0] }];
    });
    return definitions.length > 0 ? [{ pos: m[0], definitions }] : [];
  });
  const ipaGb = typeof row[0] === "string" && row[0] ? row[0] : undefined;
  return { ...(ipaGb && { ipaGb }), senses };
}

export const examShardOf = (key: string): string => {
  const c = key[0] ?? "";
  return c >= "a" && c <= "z" ? c : "_";
};

export function pickExam(shard: unknown, word: string): SsrExam | null {
  if (!shard || typeof shard !== "object") return null;
  const raw = (shard as Record<string, unknown>)[searchKey(word)];
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const kits = Array.isArray(rec.k) ? rec.k.filter((k): k is string => typeof k === "string") : [];
  const senses: SsrExamSense[] = (Array.isArray(rec.s) ? rec.s : []).flatMap((item: unknown) => {
    if (!Array.isArray(item) || typeof item[1] !== "string") return [];
    const pos = typeof item[0] === "string" ? item[0] : "";
    const example = typeof item[2] === "string" ? item[2] : "";
    const synonyms = Array.isArray(item[3]) ? item[3].filter((s): s is string => typeof s === "string") : [];
    return [{ pos, tr: item[1], example, synonyms }];
  });
  const family = Array.isArray(rec.f) ? rec.f.filter((f): f is string => typeof f === "string") : [];
  return {
    kits,
    ...(typeof rec.l === "string" && { level: rec.l }),
    ...(typeof rec.p === "number" && rec.p > 0 && { papers: rec.p }),
    ...(typeof rec.a === "number" && rec.a > 0 && { asked: rec.a }),
    senses,
    ...(typeof rec.n === "string" && rec.n && { note: rec.n }),
    ...(typeof rec.pt === "string" && rec.pt && { pattern: rec.pt }),
    ...(typeof rec.eq === "string" && rec.eq && { eq: rec.eq }),
    family,
  };
}

const EXAM_KIT_URL: Readonly<Record<string, string>> = {
  pv: "https://englishafl.site/sayfalar/ydt-phrasal-verb-listesi/",
  prep: "https://englishafl.site/sayfalar/ydt-preposition-listesi/",
  conj: "https://englishafl.site/sayfalar/ydt-baglaclar-listesi/",
  core: "https://englishafl.site/sayfalar/ydt-kelime-listesi/",
  ext: "https://englishafl.site/sayfalar/ydt-kelime-listesi/",
};

const renderBold = (sentence: string) => escapeHtml(sentence).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");

export function pickExamples(shard: unknown, words: string[], limit = 2): Example[] {
  if (!shard || typeof shard !== "object") return [];
  const out: Example[] = [];
  for (const word of words) {
    const rows: unknown = (shard as Record<string, unknown>)[searchKey(word)];
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (out.length >= limit) return out;
      if (Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "string" && !out.some((e) => e[0] === r[0]))
        out.push([r[0], r[1]]);
    }
  }
  return out;
}

export const formsOf = (row: Row): string[] =>
  Array.isArray(row[4])
    ? row[4].flatMap((f: unknown) => (Array.isArray(f) && typeof f[0] === "string" ? [f[0]] : []))
    : [];

const PRIMARY = ["common usage", "general"];
const label = (category: string) =>
  CATEGORY_LABELS[category] ?? category.charAt(0).toLocaleUpperCase("tr") + category.slice(1);

const MAX_TERMS = 8;
const MAX_GROUPS = 6;

const PLURAL_IMPERATIVE = ["ınız", "iniz", "unuz", "ünüz"];

const SHORT_IMPERATIVES: ReadonlySet<string> = new Set(["koşun", "kıyın", "sökün"]);

function isImperative(term: string, infinitives: ReadonlySet<string>): boolean {
  const ending =
    PLURAL_IMPERATIVE.find((e) => term.endsWith(e)) ?? (SHORT_IMPERATIVES.has(term) ? term.slice(-2) : undefined);
  if (!ending) return false;
  const stem = term.slice(0, -ending.length);
  return infinitives.has(`${stem}mak`) || infinitives.has(`${stem}mek`);
}

function pageTranslations(row: Row): Translation[] {
  const valid = row[1].filter((t): t is Translation => Array.isArray(t) && typeof t[0] === "string");
  const key = searchKey(row[0]);
  const infinitives = new Set(valid.map((t) => t[0]).filter((t) => /m[ae]k$/.test(t)));
  const kept = valid.filter((t) => searchKey(t[0]) !== key && !isImperative(t[0], infinitives));
  return kept.length > 0 ? kept : valid;
}

export function groupsOf(row: Row, cats: string[]): { label: string; terms: string[] }[] {
  const by = new Map<string, string[]>();
  for (const t of pageTranslations(row)) {
    const category = cats[t[1]] ?? "general";
    const terms = by.get(category) ?? [];
    if (!terms.includes(t[0])) terms.push(t[0]);
    by.set(category, terms);
  }
  const common = by.get("common usage") ?? [];
  const general = by.get("general")?.filter((t) => !common.includes(t));
  if (general?.length === 0) by.delete("general");
  else if (general && common.length > 0) by.set("general", general);
  const rank = (c: string) => (PRIMARY.includes(c) ? PRIMARY.indexOf(c) : PRIMARY.length);
  return [...by]
    .sort(([a, x], [b, y]) => rank(a) - rank(b) || y.length - x.length || label(a).localeCompare(label(b), "tr"))
    .slice(0, MAX_GROUPS)
    .map(([category, terms]) => ({ label: label(category), terms: terms.slice(0, MAX_TERMS) }));
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const link = (word: string) => `<a href="${escapeHtml(wordPath(word))}" lang="en">${escapeHtml(word)}</a>`;

function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[,;:\s]+$/, "")}…`;
}

const STYLE = `<style>
      .ssr-word { max-width: 40rem; margin: 0 auto; padding: 24px 16px 48px; font: 16px/1.5 system-ui, sans-serif; color: #201a17; }
      .ssr-word h1 { font: 600 2.25rem/1.2 Georgia, serif; margin: 8px 0 4px; }
      .ssr-word h2 { font-size: 1rem; margin: 24px 0 4px; }
      .ssr-word a { color: #904a2e; }
      .ssr-word .ipa { color: #53433e; margin: 0; }
      @media (prefers-color-scheme: dark) { .ssr-word { color: #ede0db; } .ssr-word .ipa { color: #d8c2bb; } .ssr-word a { color: #ffb59a; } }
    </style>`;

export interface Page {
  title: string;
  description: string;
  canonical: string;
  body: string;

  head: string;

  robots?: string;
}

export function wordPage(data: WordData): Page {
  const { row, cats, english, examples, form, exam, cefr, preloadShard } = data;
  const word = row[0];
  const ipa = typeof row[2] === "string" && row[2] ? row[2] : undefined;
  const ipaGb = english?.ipaGb && english.ipaGb !== ipa ? english.ipaGb : undefined;
  const level = exam?.level ?? cefr ?? undefined;
  const groups = groupsOf(row, cats);
  const terms = groups.flatMap((g) => g.terms);
  const top = [...new Set(terms)].slice(0, 6);
  const forms = formsOf(row);
  const examSummary = exam && exam.senses.length > 0 ? exam.senses.map((s) => s.tr).join("; ") : undefined;
  const examLead = exam?.senses[0]?.tr;
  const lead = examLead ?? top.join(", ");
  const summary = examSummary ?? top.join(", ");

  const title = exam
    ? `${word} ne demek? YDT/YDS anlamı | EnglishAFL Sözlük`
    : `${word} ne demek? Türkçe anlamı | EnglishAFL Sözlük`;
  const description = clip(
    exam
      ? `${word}${level ? ` (${level})` : ""}${ipa ? ` /${ipa}/` : ""}${lead ? `: ${lead}` : ""}. YDT/YDS sınav anlamı, örnek cümleler, eş anlamlılar ve Türkçe karşılıkları.`
      : `${word}${level ? ` (${level})` : ""}${ipa ? ` /${ipa}/` : ""}${lead ? `: ${lead}` : ""}. İngilizce "${word}" kelimesinin Türkçe anlamları, telaffuzu${
          examples.length > 0 ? ", örnek cümleler" : ""
        } ve İngilizce tanımı.`,
    160,
  );

  const parts: string[] = [];
  parts.push(`<p><a href="/">EnglishAFL Sözlük</a> › İngilizce → Türkçe</p>`);
  parts.push(`<h1 lang="en">${escapeHtml(word)}</h1>`);
  const ipaLine = [
    ipa ? `ABD /${escapeHtml(ipa)}/` : "",
    ipaGb ? `UK /${escapeHtml(ipaGb)}/` : "",
    level ? escapeHtml(level) : "",
    exam?.papers ? `YDT/YDS · ${exam.papers} sınav` : exam ? "YDT/YDS" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  if (ipaLine) parts.push(`<p class="ipa">${ipaLine}</p>`);
  if (form) parts.push(`<p><span lang="en">${escapeHtml(form)}</span>, ${link(word)} kelimesinin bir çekimidir.</p>`);
  if (summary) parts.push(`<p><strong lang="en">${escapeHtml(word)}</strong>: ${escapeHtml(summary)}</p>`);

  if (exam && exam.senses.length > 0) {
    parts.push("<h2>YDT/YDS Sınav Anlamı</h2>");
    if (exam.eq) parts.push(`<p>Tek kelime karşılığı: ${link(exam.eq)}</p>`);
    if (exam.pattern) parts.push(`<p>Kalıp: <span lang="en">${escapeHtml(exam.pattern)}</span></p>`);
    const items = exam.senses
      .map((s) => {
        const syn = s.synonyms.length > 0 ? ` · Eş anlam: ${s.synonyms.map(link).join(", ")}` : "";
        const ex = s.example ? `<br /><span lang="en">${renderBold(s.example)}</span>` : "";
        return `<li><strong>${escapeHtml(s.tr)}</strong>${ex}${syn}</li>`;
      })
      .join("");
    parts.push(`<ol>${items}</ol>`);
    if (exam.note) parts.push(`<p>${escapeHtml(exam.note)}</p>`);
    if (exam.family.length > 0) parts.push(`<p>Kelime ailesi: ${exam.family.map(link).join(", ")}</p>`);
    const kitKey = exam.kits.find((k) => k === "pv" || k === "prep" || k === "conj") ?? exam.kits[0] ?? "core";
    const kitUrl = EXAM_KIT_URL[kitKey] ?? EXAM_KIT_URL.core;
    parts.push(
      `<p><a href="${escapeHtml(kitUrl ?? "https://englishafl.site/sayfalar/ydt-kelime-listesi/")}" rel="noopener">EnglishAFL YDT/YDS PDF ve Anki listesi</a></p>`,
    );
  }

  parts.push("<h2>Türkçe anlamları</h2>");
  for (const g of groups) {
    parts.push(`<h3>${escapeHtml(g.label)}</h3><p>${escapeHtml(g.terms.join(", "))}</p>`);
  }
  if (english && english.senses.length > 0) {
    parts.push(`<h2>İngilizce tanımı</h2>`);
    for (const s of english.senses) {
      const items = s.definitions
        .slice(0, 5)
        .map((d) => `<li>${escapeHtml(d.text)}${d.example ? ` <i>“${escapeHtml(d.example)}”</i>` : ""}</li>`)
        .join("");
      parts.push(`<h3 lang="en">${escapeHtml(s.pos)}</h3><ol lang="en">${items}</ol>`);
    }
  }
  if (examples.length > 0) {
    const items = examples
      .map(([en, tr]) => `<li><span lang="en">${escapeHtml(en)}</span><br />${escapeHtml(tr)}</li>`)
      .join("");
    parts.push(`<h2>Örnek cümleler</h2><ul>${items}</ul>`);
  }
  if (forms.length > 0) parts.push(`<h2>Çekimler</h2><p lang="en">${escapeHtml(forms.join(", "))}</p>`);

  const canonical = `${SITE}${wordPath(word)}`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "DefinedTerm",
        name: word,
        ...(level && { termCode: level }),
        description: lead,
        url: canonical,
        inDefinedTermSet: { "@type": "DefinedTermSet", name: "EnglishAFL Sözlük", url: `${SITE}/` },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "EnglishAFL Sözlük", item: `${SITE}/` },
          { "@type": "ListItem", position: 2, name: word, item: canonical },
        ],
      },
    ],
  }).replace(/</g, "\\u003c");

  const preload = preloadShard
    ? `<link rel="preload" href="${escapeHtml(preloadShard)}" as="fetch" crossorigin />\n    `
    : "";

  return {
    title,
    description,
    canonical,
    body: `<article class="ssr-word">${parts.join("\n")}</article>`,
    head: `${preload}<script type="application/ld+json">${jsonLd}</script>`,
    ...(exam === null && { robots: "noindex, follow" }),
  };
}

export interface HomeEntry {
  word: string;
  tr?: string;
}

export const HOME_DESCRIPTION = "İngilizce sözlük, okuma ve kelime çalışma uygulaması. Ücretsiz, reklamsız, hesapsız.";

export function homePage(entries: readonly HomeEntry[]): Page {
  const items = entries
    .map(({ word, tr }) => {
      const gloss = tr ? clip(tr.split(";")[0]?.trim() ?? "", 48) : "";
      return `<li>${link(word)}${gloss ? `: ${escapeHtml(gloss)}` : ""}</li>`;
    })
    .join("");
  const body = [
    "<h1>EnglishAFL Sözlük</h1>",
    `<p>${HOME_DESCRIPTION}</p>`,
    "<p>Aradığın İngilizce kelimenin Türkçe anlamlarını, telaffuzunu ve YDT/YDS'deki kullanımını gör. Okuduğun metinde bilmediğin kelimeye dokunup anlamına bak, listene kaydet ve çalış.</p>",
    '<p>YDT ve YDS kelime, phrasal verb, preposition ve bağlaç listeleri için <a href="https://englishafl.site/" rel="noopener">EnglishAFL</a>.</p>',
    ...(items ? ["<h2>YDT/YDS'de en sık çıkan kelimeler</h2>", `<ul>${items}</ul>`] : []),
  ].join("\n");
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "EnglishAFL Sözlük",
    url: `${SITE}/`,
    inLanguage: "tr",
    description: HOME_DESCRIPTION,
  }).replace(/</g, "\\u003c");
  return {
    title: "EnglishAFL Sözlük",
    description: HOME_DESCRIPTION,
    canonical: `${SITE}/`,
    body: `<article class="ssr-word ssr-home">${body}</article>`,
    head: `<style>.ssr-home { display: none; } @media (scripting: none) { .ssr-home { display: block; } }</style>
    <script type="application/ld+json">${jsonLd}</script>`,
  };
}

const RENDERED = /<!--ssr-->[\s\S]*?<!--\/ssr-->/g;

export const shellOf = (html: string) => html.replace(RENDERED, "");

export function render(template: string, page: Page): string {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const canonical = escapeHtml(page.canonical);

  const attribute = (pattern: RegExp, value: string) => (html: string) =>
    html.replace(pattern, (_, before: string, after: string) => `${before}${value}${after}`);
  return [
    attribute(/(<title>)[^<]*(<\/title>)/, title),
    attribute(/(<meta name="description" content=")[^"]*(")/, description),
    attribute(/(<meta property="og:description" content=")[^"]*(")/, description),
    attribute(/(<meta property="og:title" content=")[^"]*(")/, title),
    attribute(/(<meta property="og:url" content=")[^"]*(")/, canonical),
    attribute(/(<link rel="canonical" href=")[^"]*(")/, canonical),

    (html: string) =>
      html.replace(
        "</head>",
        () => `<!--ssr-->
    ${
      page.robots
        ? `<meta name="robots" content="${escapeHtml(page.robots)}" />
    `
        : ""
    }${STYLE}
    ${page.head}
  <!--/ssr--></head>`,
      ),
    (html: string) =>
      html.replace('<div id="root"></div>', () => `<div id="root"><!--ssr-->${page.body}<!--/ssr--></div>`),
  ].reduce((html, step) => step(html), template);
}
