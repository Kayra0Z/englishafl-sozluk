import { blockOffset, rangeIn } from "./position";

const segmenters = new Map<string, Intl.Segmenter>();

function segmenter(lang: string, granularity: "word" | "sentence"): Intl.Segmenter {
  const key = `${lang}:${granularity}`;
  let s = segmenters.get(key);
  if (!s) {
    s = new Intl.Segmenter(lang, { granularity });
    segmenters.set(key, s);
  }
  return s;
}

export const plainText = (text: string) =>
  text
    .replace(/\p{Cf}/gu, "")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ")
    .trim();

export const lookupText = (text: string) => plainText(text).replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, "");

export const PHRASE_MAX_WORDS = 5;

export function wordCount(text: string, lang: string): number {
  let count = 0;
  for (const segment of segmenter(lang, "word").segment(text)) if (segment.isWordLike) count++;
  return count;
}

const ABBREVIATION =
  /(?:^|[\s(“"'])(?:Mr|Mrs|Ms|Mx|Dr|St|Mt|Jr|Sr|Prof|Rev|Hon|Gen|Col|Capt|Lt|Sgt|Gov|Sen|Rep|No|Vol|vs|cf|e\.g|i\.e|Doç|Yrd|Av|Op|Sn|[A-Z])\.$/u;

export function sentenceIn(text: string, offset: number, lang: string): { start: number; end: number } | null {
  if (!text) return null;
  const segments = [...segmenter(lang, "sentence").segment(text)];
  const at = Math.max(0, Math.min(offset, text.length - 1));
  let i = segments.findIndex((s) => at < s.index + s.segment.length);
  if (i < 0) return null;
  while (i > 0 && ABBREVIATION.test(segments[i - 1]?.segment.trimEnd() ?? "")) i--;
  let j = i;
  while (j < segments.length - 1 && ABBREVIATION.test(segments[j]?.segment.trimEnd() ?? "")) j++;
  const first = segments[i];
  const last = segments[j];
  if (!first || !last) return null;
  const raw = text.slice(first.index, last.index + last.segment.length);
  const start = first.index + (raw.length - raw.trimStart().length);
  const end = first.index + raw.trimEnd().length;
  return end > start ? { start, end } : null;
}

function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  if (typeof document.caretPositionFromPoint === "function") {
    const position = document.caretPositionFromPoint(x, y);
    return position && { node: position.offsetNode, offset: position.offset };
  }
  if (typeof document.caretRangeFromPoint === "function") {
    const range = document.caretRangeFromPoint(x, y);
    return range && { node: range.startContainer, offset: range.startOffset };
  }
  return null;
}

const SLOP = 4;

export function wordAt(x: number, y: number, lang: string): { word: string; range: Range } | null {
  const caret = caretAt(x, y);
  if (!caret || !(caret.node instanceof Text)) return null;
  const text = caret.node.data;
  const segments = segmenter(lang, "word").segment(text);

  const segment = [caret.offset, caret.offset - 1]
    .filter((i) => i >= 0 && i < text.length)
    .map((i) => segments.containing(i))
    .find((s) => s?.isWordLike);
  if (!segment) return null;
  const range = document.createRange();
  range.setStart(caret.node, segment.index);
  range.setEnd(caret.node, segment.index + segment.segment.length);
  const isHit = [...range.getClientRects()].some(
    (r) => x >= r.left - SLOP && x <= r.right + SLOP && y >= r.top - SLOP && y <= r.bottom + SLOP,
  );
  const word = plainText(segment.segment);
  return isHit && /\p{L}/u.test(word) ? { word, range } : null;
}

export function selectionIn(page: Element): { text: string; range: Range } | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  if (!page.contains(range.commonAncestorContainer)) return null;
  const text = selection.toString();
  return /\p{L}/u.test(text) ? { text, range: range.cloneRange() } : null;
}

export function sentenceAround(range: Range, lang: string): { text: string; range: Range } | null {
  const at = blockOffset(range);
  if (!at) return null;
  const { block } = at;
  const text = block.textContent ?? "";
  const bounds = sentenceIn(text, at.offset, lang);
  const sentence = bounds && rangeIn(block, bounds.start, bounds.end);
  return bounds && sentence ? { text: plainText(text.slice(bounds.start, bounds.end)), range: sentence } : null;
}

export function wordRangeAt(block: Element, offset: number, lang: string): Range | null {
  const segment = segmenter(lang, "word")
    .segment(block.textContent ?? "")
    .containing(offset);
  return segment?.isWordLike ? rangeIn(block, segment.index, segment.index + segment.segment.length) : null;
}

const PHRASE_MAX = 4;

export function phrasesAround(text: string, offset: number, lang: string): string[] {
  const runs: { word: string; start: number; end: number }[][] = [[]];
  for (const s of segmenter(lang, "word").segment(text)) {
    if (s.isWordLike) runs.at(-1)?.push({ word: s.segment, start: s.index, end: s.index + s.segment.length });
    else if (/\S/.test(s.segment)) runs.push([]);
  }
  for (const run of runs) {
    const at = run.findIndex((w) => offset >= w.start && offset < w.end);
    if (at < 0) continue;
    const out: string[] = [];
    for (let size = Math.min(PHRASE_MAX, run.length); size >= 2; size--) {
      for (let from = Math.max(0, at - size + 1); from <= at && from + size <= run.length; from++) {
        const words = run.slice(from, from + size).map((w) => plainText(w.word));
        if (words[0]?.toLowerCase() !== "to") out.push(words.join(" "));
      }
    }
    return out;
  }
  return [];
}

const hasHighlights = () => typeof CSS !== "undefined" && "highlights" in CSS;
const SAVED = "saved-word";

export function markSavedWords(
  root: Element,
  spellings: Set<string>,
  lang: string,
  toKey: (text: string) => string = (text) => text.toLowerCase(),
): void {
  if (!hasHighlights()) return;
  const longest = Math.min(PHRASE_MAX, Math.max(1, ...[...spellings].map((s) => s.split(" ").length)));
  const ranges: Range[] = [];
  for (const block of root.querySelectorAll("[data-s] > [data-b]")) {
    const text = block.textContent ?? "";
    const words = [...segmenter(lang, "word").segment(text)].filter((s) => s.isWordLike);
    for (let i = 0; i < words.length; ) {
      let matched = 0;
      for (let n = Math.min(longest, words.length - i); n >= 1 && !matched; n--) {
        const first = words[i];
        const last = words[i + n - 1];
        if (!first || !last) break;
        const end = last.index + last.segment.length;
        const key = toKey(plainText(text.slice(first.index, end)));
        if (!spellings.has(key) && !spellings.has(key.replace(/'s$/, ""))) continue;
        const range = rangeIn(block, first.index, end);
        if (range) ranges.push(range);
        matched = n;
      }
      i += matched || 1;
    }
  }
  CSS.highlights.set(SAVED, new Highlight(...ranges));
}

export function clearSavedWords(): void {
  if (hasHighlights()) CSS.highlights.delete(SAVED);
}

const SPOKEN = "read-aloud";

export function markSpoken(range: Range | null): void {
  if (!hasHighlights()) return;
  if (range) CSS.highlights.set(SPOKEN, new Highlight(range));
  else CSS.highlights.delete(SPOKEN);
}

const PLACE = "reader-place";

export function markPlace(range: Range | null): void {
  if (!hasHighlights()) return;
  if (range) CSS.highlights.set(PLACE, new Highlight(range));
  else CSS.highlights.delete(PLACE);
}

const SAID = "read-aloud-said";
const SAYING = "read-aloud-word";

export function markSaid(said: Range | null, word: Range | null): void {
  if (!hasHighlights()) return;
  if (said) CSS.highlights.set(SAID, new Highlight(said));
  else CSS.highlights.delete(SAID);
  if (word) {
    const highlight = new Highlight(word);
    highlight.priority = 1;
    CSS.highlights.set(SAYING, highlight);
  } else CSS.highlights.delete(SAYING);
}

const HIGHLIGHT = "lookup";

export function markWord(range: Range | null): void {
  if (!hasHighlights()) return;
  if (!range) {
    CSS.highlights.delete(HIGHLIGHT);
    return;
  }
  const highlight = new Highlight(range);
  highlight.priority = 1;
  CSS.highlights.set(HIGHLIGHT, highlight);
}
