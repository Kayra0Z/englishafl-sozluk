import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..");

const NOT_UI = new Set([
  "features/ai/tasks.ts",
  "features/sozluk/categories.ts",
  "features/sozluk/dictionary.ts",
  "features/listeler/spelling.ts",
  "features/oku/shelf.ts",
  "features/oku/search.ts",
  "features/oku/lookup.ts",
  "features/oku/import/txt.ts",
  "lib/modes.ts",
]);

const SAME = [
  "EnglishAFL Sözlük",
  "Sözlük",
  "YDT/YDS",
  "Türkçe",
  "Vikisözlük (Wiktionary) · kaikki.org",
  "Wikimedia Commons · Vikisözlük",

  "Google Gemini",
  "Google Translate",
  "Oxford Learner's",
  "Vocabulary.com",
  "Thesaurus.com",
  "dict.cc",
  "Reverso Context",
  "Sesli Sözlük",
];

const BY_LENGTH = [...SAME].sort((a, b) => b.length - a.length);

const TURKISH = /[çğıöşüÇĞİÖŞÜ]/;

const LABEL =
  /(?:^|[\s{(,])(label|title|description|aria-label|placeholder|handleLabel|backLabel|clearLabel|action|message|close-label)[=:]\s*"([^"]*[a-zçğıöşü]{2}[^"]*)"/;

const ASCII_TURKISH = /["`>](?:Sayfa\b|Kaynak\b|Temizle\b|Vurgular\b|.*\bya da\b)/;

const JSX_TEXT = /^[A-ZÇĞİÖŞÜ][a-zçğıöşü]+(?: [^{}<>=;()]+)?$/;

function* sourceFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* sourceFiles(path);
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "strings.ts") yield path;
  }
}

function codeLines(text: string): [number, string][] {
  const out: [number, string][] = [];
  let inStrings = false;
  let inComment = false;
  text.split("\n").forEach((raw, i) => {
    const line = raw.trim();
    if (inStrings) {
      if (raw.startsWith("});")) inStrings = false;
      return;
    }
    if (line.includes("defineStrings({")) {
      inStrings = !line.endsWith("});");
      return;
    }
    if (inComment || line.startsWith("/*")) {
      inComment = !line.includes("*/");
      return;
    }
    if (line.startsWith("//") || line.startsWith("*")) return;
    out.push([i + 1, line.replace(/\s\/\/.*$/, "").replace(/\{\/\*.*?\*\/\}/g, "")]);
  });
  return out;
}

describe("UI text", () => {
  it("lives in strings modules, in both languages", () => {
    const left: string[] = [];
    for (const path of sourceFiles(SRC)) {
      const file = relative(SRC, path).replaceAll("\\", "/");
      if (NOT_UI.has(file)) continue;
      for (const [n, line] of codeLines(readFileSync(path, "utf8"))) {
        const bare = BY_LENGTH.reduce((s, same) => s.replaceAll(same, ""), line);
        const label = LABEL.exec(bare)?.[2];
        const isText =
          TURKISH.test(bare) ||
          ASCII_TURKISH.test(bare) ||
          (label !== undefined && !/^https?:|^[\w-]+$/.test(label)) ||
          (file.endsWith(".tsx") && JSX_TEXT.test(bare));
        if (isText) left.push(`${file}:${n}: ${line}`);
      }
    }
    expect(left).toEqual([]);
  });
});
