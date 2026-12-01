import {
  type Block,
  buildSections,
  countChars,
  ImportError,
  type ImportedBook,
  type Run,
  runsText,
  type TocEntry,
  titleSections,
} from "../model";

export function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1254").decode(bytes);
  }
}

export function importTxt(bytes: Uint8Array, fileName: string): ImportedBook {
  return importText(decodeText(bytes), fileName.replace(/\.[^.]+$/, ""));
}

const LANGUAGES: Record<string, string> = { english: "en", turkish: "tr" };

function importText(raw: string, fallbackTitle: string): ImportedBook {
  let text = raw.replace(/\r\n?/g, "\n").replace(/^﻿/, "");
  const meta: { title?: string; author?: string; lang?: string } = {};

  const start = /^\*{3} ?START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*$/im.exec(text);
  if (start) {
    const header = text.slice(0, start.index);
    meta.title = /^Title:\s*(.+)$/m.exec(header)?.[1]?.trim();
    meta.author = /^Author:\s*(.+)$/m.exec(header)?.[1]?.trim();
    meta.lang = LANGUAGES[/^Language:\s*(.+)$/m.exec(header)?.[1]?.trim().toLowerCase() ?? ""];
    text = text.slice(start.index + start[0].length);
    const end = /^\*{3} ?END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK.*$/im.exec(text);
    if (end) text = text.slice(0, end.index);
  }

  const blocks: Block[] = [];
  for (const paragraph of splitParagraphs(text)) {
    const block = toBlock(paragraph, blocks.length === 0);
    if (block) blocks.push(block);
  }
  if (blocks.length === 0) throw new ImportError("empty");
  demoteContents(blocks);

  const breaks = new Set<number>();
  const headings: { title: string; index: number }[] = [];
  for (const [index, block] of blocks.entries()) {
    if (block.type !== "heading") continue;
    breaks.add(index);
    headings.push({ title: runsText(block.runs).replace(/\n/g, " "), index });
  }

  const { sections, locate } = buildSections(blocks, breaks);
  const toc: TocEntry[] = headings.map((h) => ({ title: h.title, locator: locate(h.index), depth: 0 }));
  titleSections(sections, toc);
  return {
    title: meta.title || fallbackTitle,
    author: meta.author,
    lang: meta.lang,
    toc,
    sections,
    charCount: countChars(sections),
  };
}

interface Paragraph {
  lines: string[];

  blanksBefore: number;

  wrap: number;
}

function splitParagraphs(text: string): Paragraph[] {
  const lines = text.split("\n").map((line) => line.replace(/\s+$/, ""));
  const lengths = lines
    .filter(Boolean)
    .map((l) => l.length)
    .sort((a, b) => a - b);
  const median = lengths[lengths.length >> 1] ?? 0;

  const isWrapped = median > 0 && median <= 100;
  const wrap = isWrapped ? (lengths[Math.floor(lengths.length * 0.95)] ?? 0) : 0;

  const paragraphs: Paragraph[] = [];
  let current: string[] = [];
  let blanks = 0;
  let blanksBefore = 0;
  const end = () => {
    if (current.length) paragraphs.push({ lines: current, blanksBefore, wrap });
    current = [];
  };
  for (const line of lines) {
    if (!line.trim()) {
      end();
      blanks++;
      continue;
    }
    if (current.length === 0) blanksBefore = blanks;
    blanks = 0;
    current.push(line);
    if (!isWrapped) end();
  }
  end();
  return paragraphs;
}

const HEADING =
  /^(?:(?:chapter|part|book|letter|stave|bölüm|k[ıi]s[ıi]m|kitap)\s+(?:\d+|[ivxlcdm]+\b).*|\p{L}+\s+(?:bölüm|k[ıi]s[ıi]m)|[ivxlcdm]+\.?|prologue|epilogue|preface|introduction|önsöz|sonsöz|giriş)$/iu;

function toBlock({ lines, blanksBefore, wrap }: Paragraph, isFirst: boolean): Block | undefined {
  const first = lines[0]?.trim() ?? "";
  if (lines.length === 1 && /^\[Illustration[^\]]*\]$/i.test(first)) return undefined;

  const isShort = lines.length <= 2 && lines.every((l) => l.trim().length <= 70);
  const isCapitals = /\p{Lu}/u.test(first) && first === first.toLocaleUpperCase();
  if (isShort && (HEADING.test(first) || isFirst || (blanksBefore >= 3 && isCapitals))) {
    return { type: "heading", level: 2, runs: [{ text: lines.map((l) => l.trim()).join("\n") }] };
  }

  const indents = lines.map((l) => /^\s*/.exec(l)?.[0].length ?? 0);
  const isQuote = indents.every((n) => n >= 2);

  const isVerse =
    wrap > 0 &&
    lines.some((line, i) => {
      const next = lines[i + 1]?.trim().split(/\s/, 1)[0];
      return next !== undefined && line.trimEnd().length + 1 + next.length <= wrap;
    });
  let joined: string;
  if (isVerse) {
    const common = Math.min(...indents);
    joined = lines.map((l) => l.slice(common)).join("\n");
  } else {
    joined = lines
      .map((l) => l.trim())
      .join(" ")
      .replace(/ {2,}/g, " ");
  }
  const runs = italics(joined);
  return isQuote ? { type: "quote", runs } : { type: "paragraph", runs };
}

function demoteContents(blocks: Block[]) {
  let start = 0;
  for (let i = 0; i <= blocks.length; i++) {
    if (blocks[i]?.type === "heading") continue;
    if (i - start >= 3) {
      for (let j = start; j < i; j++) {
        const block = blocks[j];
        if (block?.type === "heading") blocks[j] = { type: "paragraph", runs: block.runs };
      }
    }
    start = i + 1;
  }
}

function italics(text: string): Run[] {
  const runs: Run[] = [];
  let last = 0;
  for (const match of text.matchAll(/(?<![\p{L}\d])_([^_\n]+?)_(?![\p{L}\d])/gu)) {
    if (match.index > last) runs.push({ text: text.slice(last, match.index) });
    runs.push({ text: match[1] ?? "", marks: ["i"] });
    last = match.index + match[0].length;
  }
  if (last < text.length) runs.push({ text: text.slice(last) });
  return runs;
}
