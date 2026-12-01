import { tOf } from "../../../lib/i18n";
import { buildSections, countChars, ImportError, type ImportedBook, type TocEntry, titleSections } from "../model";
import { SHELF } from "../strings";
import { HtmlConverter, resolveRefs } from "./html";

export interface DocumentInfo {
  title?: string | undefined;
  author?: string | undefined;
  lang?: string | undefined;
  cover?: Blob | undefined;

  fileName: string;

  images?: ReadonlyMap<string, Blob>;
}

const KEY = "doc";
const HEADINGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

export async function bookFromHtml(doc: Document, info: DocumentInfo): Promise<ImportedBook> {
  const body = doc.body ?? doc.documentElement;
  const images = new Map(info.images);
  for (const img of body.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    if (src.startsWith("data:") && !images.has(src)) {
      const blob = await fetch(src).then(
        (r) => r.blob(),
        () => undefined,
      );
      if (blob) images.set(src, blob);
    }
  }

  const used = HEADINGS.filter((tag) => body.querySelector(tag) !== null);
  const cuts = used.slice(0, 2);
  const targets = new Set<string>();
  let n = 0;
  for (const heading of body.querySelectorAll(cuts.join(",") || "h1")) {
    if (!heading.id) heading.id = `chapter-${++n}`;
    targets.add(`${KEY}#${heading.id}`);
  }

  const converter = new HtmlConverter(targets);
  converter.convert(body, {
    key: KEY,
    resolve: (href) => (href.startsWith("#") ? `${KEY}${href}` : undefined),
    image: (src) => images.get(src),
  });
  const { blocks, ids, breaks } = converter;
  if (blocks.length === 0) throw new ImportError("empty");
  const { sections, locate } = buildSections(blocks, breaks);
  resolveRefs(blocks, ids, locate);
  if (countChars(sections) === 0) throw new ImportError("empty");

  const levels = used.slice(0, 3).map((tag) => Number(tag.slice(1)));
  const top = levels[0] ?? 1;
  const toc: TocEntry[] = [];
  for (const [s, section] of sections.entries()) {
    for (const [b, block] of section.blocks.entries()) {
      if (block.type !== "heading" || !levels.includes(block.level)) continue;
      const title = block.runs
        .map((r) => r.text)
        .join("")
        .replace(/\s+/g, " ")
        .trim();
      if (title) toc.push({ title, locator: { section: s, block: b, offset: 0 }, depth: levels.indexOf(block.level) });
    }
  }

  if (toc.length > 1 && toc.filter((e) => e.depth === 0).length === 1 && toc[0]?.depth === 0 && top === 1) {
    toc.shift();
    for (const entry of toc) entry.depth = Math.max(0, entry.depth - 1);
  }
  titleSections(sections, toc);

  const firstHeading = body.querySelector("h1")?.textContent?.replace(/\s+/g, " ").trim();
  const title =
    clean(info.title) || clean(doc.title) || clean(firstHeading) || info.fileName.replace(/\.[^.]+$/, "").trim();
  return {
    title: title || tOf(SHELF).untitledDocument,
    author: clean(info.author),
    lang:
      clean(info.lang)?.slice(0, 2).toLowerCase() || doc.documentElement.lang?.slice(0, 2).toLowerCase() || undefined,
    cover: info.cover,
    toc,
    sections,
    charCount: countChars(sections),
  };
}

const clean = (value: string | null | undefined) => value?.replace(/\s+/g, " ").trim() || undefined;

export const blankDocument = () =>
  new DOMParser().parseFromString("<!doctype html><title></title><body></body>", "text/html");

export function base64Blob(data: string, type: string): Blob | undefined {
  try {
    const binary = atob(data.replace(/\s+/g, ""));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  } catch {
    return undefined;
  }
}
