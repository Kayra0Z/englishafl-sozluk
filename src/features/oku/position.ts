import type { Locator } from "../../lib/db";
import { type Block, blockText, type TocEntry } from "./model";

export function progressAt(sectionChars: number[], locator: Locator, blocks: Block[]): number {
  const total = sectionChars.reduce((sum, n) => sum + n, 0);
  if (total === 0) return 0;
  let before = locator.offset;
  for (let s = 0; s < locator.section; s++) before += sectionChars[s] ?? 0;
  for (let b = 0; b < locator.block; b++) {
    const block = blocks[b];
    if (block) before += blockText(block).length;
  }
  return Math.min(1, before / total);
}

export function sectionAt(sectionChars: number[], fraction: number): { section: number; chars: number } {
  const total = sectionChars.reduce((sum, n) => sum + n, 0);
  let left = Math.max(0, Math.min(1, fraction)) * total;
  for (const [section, chars] of sectionChars.entries()) {
    if (left < chars || section === sectionChars.length - 1) return { section, chars: Math.min(left, chars) };
    left -= chars;
  }
  return { section: 0, chars: 0 };
}

export function locatorIn(section: number, blocks: Block[], chars: number): Locator {
  let left = chars;
  for (const [block, value] of blocks.entries()) {
    const length = blockText(value).length;
    if (left < length) return { section, block, offset: Math.floor(left) };
    left -= length;
  }
  const last = blocks.at(-1);
  return { section, block: Math.max(0, blocks.length - 1), offset: last ? Math.max(0, blockText(last).length - 1) : 0 };
}

export function chapterAt(toc: TocEntry[], at: Locator): number {
  let found = -1;
  for (const [i, entry] of toc.entries()) {
    const l = entry.locator;
    if (l.section < at.section || (l.section === at.section && l.block <= at.block)) found = i;
    else break;
  }
  return found;
}

export function chapterProgress(
  toc: TocEntry[],
  sectionChars: number[],
  index: number,
  progress: number,
): number | undefined {
  const total = sectionChars.reduce((sum, n) => sum + n, 0);
  const entry = toc[index];
  if (total === 0 || !entry) return undefined;
  const startOf = (section: number) => sectionChars.slice(0, section).reduce((sum, n) => sum + n, 0) / total;
  const start = startOf(entry.locator.section);
  const next = toc[index + 1];
  const end = next ? startOf(next.locator.section) : 1;
  return end > start ? Math.max(0, Math.min(1, (progress - start) / (end - start))) : undefined;
}

export function pageIn(counts: readonly number[], page: number): { section: number; index: number } | undefined {
  let before = 0;
  for (const [section, count] of counts.entries()) {
    if (page <= before + count) return { section, index: Math.max(0, page - before - 1) };
    before += count;
  }
  return undefined;
}

export const encodeLocator = (l: Locator) => `${l.section}:${l.block}:${l.offset}`;

export function decodeLocator(value: string | undefined): Locator | undefined {
  const [section, block, offset] = (value ?? "").split(":").map(Number);
  if (!Number.isInteger(section) || !Number.isInteger(block)) return undefined;
  return { section: section ?? 0, block: block ?? 0, offset: Number.isInteger(offset) ? (offset ?? 0) : 0 };
}

function textNodes(element: Element): Text[] {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node instanceof Text) nodes.push(node);
  return nodes;
}

export function textOffsetAt(element: Element, edge: number, side: "bottom" | "right" = "bottom"): number {
  const range = document.createRange();
  let before = 0;
  for (const node of textNodes(element)) {
    range.selectNodeContents(node);
    if (range.getBoundingClientRect()[side] <= edge) {
      before += node.length;
      continue;
    }

    let lo = 0;
    let hi = node.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      range.setStart(node, mid);
      range.setEnd(node, mid + 1);
      if (range.getBoundingClientRect()[side] <= edge) lo = mid + 1;
      else hi = mid;
    }
    return before + lo;
  }
  return 0;
}

export function rectOfOffset(element: Element, offset: number): DOMRect | undefined {
  let left = offset;
  for (const node of textNodes(element)) {
    if (left < node.length) {
      const range = document.createRange();
      range.setStart(node, left);
      range.setEnd(node, left + 1);
      const rect = [...range.getClientRects()].find((r) => r.height > 0);
      if (rect) return rect;
      break;
    }
    left -= node.length;
  }
  return element.getClientRects()[0];
}

export const topOfOffset = (element: Element, offset: number): number =>
  rectOfOffset(element, offset)?.top ?? element.getBoundingClientRect().top;

export function rangeIn(element: Element, start: number, end: number): Range | null {
  const range = document.createRange();
  let before = 0;
  let isStarted = false;
  for (const node of textNodes(element)) {
    const after = before + node.length;
    if (!isStarted && start < after) {
      range.setStart(node, start - before);
      isStarted = true;
    }
    if (isStarted && end <= after) {
      range.setEnd(node, end - before);
      return range;
    }
    before = after;
  }
  return null;
}

export function blockAt(blocks: ArrayLike<HTMLElement>, y: number): HTMLElement | undefined {
  let lo = 0;
  let hi = blocks.length - 1;
  if (hi < 0) return undefined;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const block = blocks[mid];
    if (block && block.getBoundingClientRect().bottom <= y) lo = mid + 1;
    else hi = mid;
  }
  return blocks[lo];
}

export function pointOffset(node: Node, offset: number): { block: HTMLElement; offset: number } | null {
  const block = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>("[data-b]");
  if (!block) {
    const before = node.childNodes[offset - 1];
    return before instanceof HTMLElement && before.dataset.b !== undefined
      ? { block: before, offset: before.textContent?.length ?? 0 }
      : null;
  }
  const range = document.createRange();
  range.setStart(block, 0);
  range.setEnd(node, offset);
  return { block, offset: range.toString().length };
}

export const blockOffset = (range: Range) => pointOffset(range.startContainer, range.startOffset);

function pointIn(element: Element, offset: number): { node: Text; offset: number } | null {
  let left = offset;
  const nodes = textNodes(element);
  for (const node of nodes) {
    if (left <= node.length) return { node, offset: left };
    left -= node.length;
  }
  const last = nodes.at(-1);
  return last ? { node: last, offset: last.length } : null;
}

const blockElement = (root: Element, at: Locator) =>
  root.querySelector(`[data-s="${at.section}"] > [data-b="${at.block}"]`);

export function rangeBetween(root: Element, start: Locator, end: Locator): Range | null {
  const from = blockElement(root, start);
  const to = blockElement(root, end);
  const a = from && pointIn(from, start.offset);
  const b = to && pointIn(to, end.offset);
  if (!a || !b) return null;
  const range = document.createRange();
  range.setStart(a.node, a.offset);
  range.setEnd(b.node, b.offset);
  return range;
}

export function locatorOf(element: HTMLElement, offset = 0): Locator | undefined {
  const section = element.parentElement?.dataset.s;
  const block = element.dataset.b;
  if (section === undefined || block === undefined) return undefined;
  return { section: Number(section), block: Number(block), offset };
}
