import { type Locator, loadSections } from "../../lib/db";
import { type Block, blockText } from "./model";

function foldChar(ch: string, lang: string): string {
  if (ch.length !== 1) return ch;
  if (/\s/.test(ch)) return " ";
  if (ch === "’" || ch === "‘") return "'";
  const lower = ch.toLocaleLowerCase(lang).normalize("NFD")[0] ?? ch;
  return lower === "ı" ? "i" : lower;
}

export function foldForSearch(text: string, lang: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      out += text.slice(i, i + 2);
      i++;
    } else out += foldChar(text.charAt(i), lang);
  }
  return out;
}

export interface Hit {
  locator: Locator;
  length: number;
  before: string;
  match: string;
  after: string;
}

const CONTEXT = 40;

export function findInBlocks(blocks: Block[], section: number, query: string, lang: string): Hit[] {
  const hits: Hit[] = [];
  for (const [block, value] of blocks.entries()) {
    const text = blockText(value);
    const folded = foldForSearch(text, lang);
    for (let at = folded.indexOf(query); at >= 0; at = folded.indexOf(query, at + query.length)) {
      const start = Math.max(0, at - CONTEXT);
      const before = text.slice(start, at).replace(/\s+/g, " ");
      hits.push({
        locator: { section, block, offset: at },
        length: query.length,
        before: start > 0 ? `…${before.replace(/^\S*\s/, "")}` : before,
        match: text.slice(at, at + query.length),
        after: text.slice(at + query.length, at + query.length + CONTEXT).replace(/\s+/g, " "),
      });
    }
  }
  return hits;
}

export const MAX_HITS = 500;
const BATCH = 10;

export async function searchBook(
  book: { id: number; sectionCount: number },
  query: string,
  lang: string,
  onHits: (hits: Hit[]) => void,
  isCancelled: () => boolean,
): Promise<Hit[]> {
  const folded = foldForSearch(query.trim(), lang);
  const hits: Hit[] = [];
  for (let first = 0; first < book.sectionCount && hits.length < MAX_HITS; first += BATCH) {
    const indexes = Array.from({ length: Math.min(BATCH, book.sectionCount - first) }, (_, k) => first + k);
    const sections = await loadSections(book.id, indexes);
    if (isCancelled()) return hits;
    for (const [k, section] of sections.entries()) {
      if (section) hits.push(...findInBlocks(section.blocks, first + k, folded, lang));
    }
    onHits(hits.slice(0, MAX_HITS));
  }
  return hits.slice(0, MAX_HITS);
}
