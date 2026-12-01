import type { Locator } from "../../lib/db";

export type Mark = "i" | "b" | "sup" | "sub" | "code";

export interface Run {
  text: string;
  marks?: Mark[];

  href?: string;

  to?: Locator;

  note?: Locator;
}

export type Block =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; runs: Run[] }
  | { type: "paragraph"; runs: Run[] }
  | { type: "quote"; runs: Run[] }
  | { type: "listItem"; runs: Run[]; depth: number; ordered: boolean }
  | { type: "footnote"; runs: Run[] }
  | { type: "preformatted"; text: string }
  | { type: "image"; image: Blob; alt?: string }
  | { type: "rule" }
  | { type: "table"; rows: Run[][][] };

export interface Section {
  title?: string;
  blocks: Block[];
}

export interface TocEntry {
  title: string;
  locator: Locator;
  depth: number;
}

export interface ImportedBook {
  title: string;
  author?: string;
  lang?: string;
  cover?: Blob;
  toc: TocEntry[];
  sections: Section[];
  charCount: number;

  source?: string;
}

export type ImportErrorCode =
  | "not-epub"
  | "corrupt"
  | "drm"
  | "password"
  | "fixed-layout"
  | "empty"
  | "scanned"
  | "pdf-offline"
  | "compression"
  | "unsupported"
  | "unreadable"
  | "offline"
  | "invalid-url"
  | "blocked"
  | "not-found"
  | "refused"
  | "upstream"
  | "timeout"
  | "too-large"
  | "rate-limited"
  | "type";

export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
  }
}

export function blockText(block: Block): string {
  switch (block.type) {
    case "preformatted":
      return block.text;
    case "image":
    case "rule":
      return "";
    case "table":
      return block.rows.map((row) => row.map(runsText).join("\t")).join("\n");
    default:
      return runsText(block.runs);
  }
}

export function runsText(runs: Run[]): string {
  return runs.map((r) => r.text).join("");
}

export const SECTION_CHARS = 30_000;

export function buildSections(blocks: Block[], breaks: ReadonlySet<number>) {
  const sections: Section[] = [];
  const starts: number[] = [];
  let size = 0;

  let hasBody = false;
  blocks.forEach((block, i) => {
    const length = blockText(block).length;
    const isChapter = breaks.has(i) && hasBody;
    const isFull = size > 0 && size + length > SECTION_CHARS;

    const isGoodCut = block.type === "heading" && size >= (SECTION_CHARS * 2) / 3;
    if (sections.length === 0 || isChapter || isFull || isGoodCut) {
      sections.push({ blocks: [] });
      starts.push(i);
      size = 0;
      hasBody = false;
    }
    sections[sections.length - 1]?.blocks.push(block);
    size += length;
    if (block.type !== "heading" && block.type !== "image" && block.type !== "rule") hasBody = true;
  });

  const locate = (index: number): Locator => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((starts[mid] ?? 0) <= index) lo = mid;
      else hi = mid - 1;
    }
    return { section: lo, block: index - (starts[lo] ?? 0), offset: 0 };
  };

  return { sections, locate };
}

export function titleSections(sections: Section[], toc: TocEntry[]) {
  for (const [s, section] of sections.entries()) {
    let title = toc.find((e) => e.locator.section === s && e.locator.block === 0)?.title;
    if (!title) {
      let best: TocEntry | undefined;
      for (const e of toc) {
        const isBefore = e.locator.section < s;
        const isLater =
          !best ||
          e.locator.section > best.locator.section ||
          (e.locator.section === best.locator.section && e.locator.block >= best.locator.block);
        if (isBefore && isLater) best = e;
      }
      title = best?.title;
    }
    section.title = title;
  }
}

export function sectionLength(section: Section): number {
  let count = 0;
  for (const block of section.blocks) count += blockText(block).length;
  return count;
}

export function countChars(sections: Section[]): number {
  let count = 0;
  for (const section of sections) count += sectionLength(section);
  return count;
}

export function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}
