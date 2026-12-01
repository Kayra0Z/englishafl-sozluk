import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import {
  examShardOf,
  type HomeEntry,
  homePage,
  pickExam,
  type Row,
  render,
  SITE,
  SITEMAP_MIN_ZIPF10,
  searchKey,
  wordPath,
} from "../api/_word.js";
import { DICT_VERSION } from "../src/features/sozluk/dictVersion.js";
import { EXAM_VERSION } from "../src/features/sozluk/examVersion.js";

const PER_FILE = 45_000;

const escapeXml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c] ?? c);

const urlset = (locs: string[]) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs
    .map((loc) => `  <url><loc>${escapeXml(loc)}</loc></url>`)
    .join("\n")}\n</urlset>\n`;

export function sitemapWords(rows: readonly Row[], preferred?: readonly string[]): string[] {
  const valid = rows.filter((r) => r[1].length > 0 && !r[0].includes("/"));
  if (preferred && preferred.length > 0) {
    const byKey = new Map<string, string>();
    for (const row of valid) {
      const key = searchKey(row[0]);
      if (!byKey.has(key)) byKey.set(key, row[0]);
    }
    const out: string[] = [];
    const seen = new Set<string>();
    for (const word of preferred) {
      const head = byKey.get(searchKey(word));
      if (head && !seen.has(head)) {
        seen.add(head);
        out.push(head);
      }
    }
    return out;
  }
  const kept = valid.filter((r) => (r[3] ?? 0) >= SITEMAP_MIN_ZIPF10);
  kept.sort((a, b) => (b[3] ?? 0) - (a[3] ?? 0) || (a[0] < b[0] ? -1 : 1));
  return [...new Set(kept.map((r) => r[0]))];
}

export function sitemapFiles(words: readonly string[]): Record<string, string> {
  const locs = [`${SITE}/`, ...words.map((w) => `${SITE}${wordPath(w)}`)];
  const out: Record<string, string> = {};
  for (let i = 0; i * PER_FILE < locs.length; i++) {
    out[`sitemap-${i + 1}.xml`] = urlset(locs.slice(i * PER_FILE, (i + 1) * PER_FILE));
  }
  const parts = Object.keys(out).map((name) => `  <sitemap><loc>${SITE}/${name}</loc></sitemap>`);
  out["sitemap.xml"] =
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${parts.join("\n")}\n</sitemapindex>\n`;
  return out;
}

function readRows(dir: string): Row[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .flatMap((name) => (JSON.parse(readFileSync(join(dir, name), "utf8")) as { w: Row[] }).w);
}

function readExamWords(publicDir: string): string[] | undefined {
  const path = join(publicDir, "exam", EXAM_VERSION, "index.json");
  if (!existsSync(path)) return undefined;
  const data = JSON.parse(readFileSync(path, "utf8")) as { words?: string[] };
  return Array.isArray(data.words) && data.words.length > 0 ? data.words : undefined;
}

export const HOME_LINKS = 200;

function homeEntries(publicDir: string, words: readonly string[]): HomeEntry[] {
  const shards = new Map<string, unknown>();
  return words.map((word) => {
    const letter = examShardOf(searchKey(word));
    if (!shards.has(letter)) {
      const path = join(publicDir, "exam", EXAM_VERSION, `${letter}.json`);
      shards.set(letter, existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null);
    }
    const tr = pickExam(shards.get(letter), word)?.senses[0]?.tr;
    return tr ? { word, tr } : { word };
  });
}

export function sitemap(publicDir = "public"): Plugin {
  let words: string[] | undefined;
  const list = () =>
    (words ??= sitemapWords(readRows(join(publicDir, "dict", DICT_VERSION, "s")), readExamWords(publicDir)));
  return {
    name: "sitemap",
    apply: "build",

    transformIndexHtml: {
      order: "post",
      handler: (html) => render(html, homePage(homeEntries(publicDir, list().slice(0, HOME_LINKS)))),
    },
    generateBundle() {
      const files = sitemapFiles(list());
      for (const [fileName, source] of Object.entries(files)) this.emitFile({ type: "asset", fileName, source });
    },
  };
}
