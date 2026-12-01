import type { Annotation, Locator } from "../../lib/db";
import { plainText } from "./lookup";
import { type Block, blockText } from "./model";
import { locatorIn, progressAt, sectionAt } from "./position";

interface Indexed {
  text: string;

  at: { block: number; offset: number }[];
}

export function indexSection(blocks: Block[]): Indexed {
  let text = "";
  const at: Indexed["at"] = [];
  for (const [block, value] of blocks.entries()) {
    const source = blockText(value);
    for (let offset = 0; offset <= source.length; offset++) {
      const ch = offset === source.length ? " " : source.charAt(offset);
      if (/\p{Cf}/u.test(ch)) continue;
      if (/\s/.test(ch)) {
        if (text.length > 0 && !text.endsWith(" ")) {
          text += " ";
          at.push({ block, offset: Math.min(offset, source.length) });
        }
        continue;
      }
      text += ch === "’" || ch === "‘" ? "'" : ch;
      at.push({ block, offset });
    }
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    at.pop();
  }
  return { text, at };
}

export interface BookText {
  sectionChars: number[];
  sections: Block[][];
}

export class Finder {
  private readonly book: BookText;
  private readonly indexes = new Map<number, Indexed>();
  private readonly total: number;
  private readonly before: number[] = [];

  constructor(book: BookText) {
    this.book = book;
    let sum = 0;
    for (const chars of book.sectionChars) {
      this.before.push(sum);
      sum += chars;
    }
    this.total = Math.max(1, sum);
  }

  get sectionCount(): number {
    return this.book.sections.length;
  }

  private index(section: number): Indexed {
    let found = this.indexes.get(section);
    if (!found) {
      found = indexSection(this.book.sections[section] ?? []);
      this.indexes.set(section, found);
    }
    return found;
  }

  private fraction(section: number, char: number): number {
    return ((this.before[section] ?? 0) + char) / this.total;
  }

  fractionOf(locator: Locator): number {
    return progressAt(this.book.sectionChars, locator, this.book.sections[locator.section] ?? []);
  }

  locatorAt(fraction: number): Locator {
    const { section, chars } = sectionAt(this.book.sectionChars, fraction);
    return locatorIn(section, this.book.sections[section] ?? [], chars);
  }

  textAt(locator: Locator, length: number): string {
    const { text, at } = this.index(locator.section);
    const from = at.findIndex(
      (p) => p.block > locator.block || (p.block === locator.block && p.offset >= locator.offset),
    );
    return from < 0 ? "" : text.slice(from, from + length);
  }

  private exact(quote: string, sections: Iterable<number>) {
    const out: { section: number; start: number; end: number }[] = [];
    for (const section of sections) {
      const { text } = this.index(section);
      for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) {
        out.push({ section, start: i, end: i + quote.length });
      }
    }
    return out;
  }

  private fuzzy(quote: string, sections: Iterable<number>) {
    const lower = quote.toLowerCase();
    const edge = Math.min(16, Math.ceil(lower.length / 2));
    const head = lower.slice(0, edge);
    const tail = lower.slice(-edge);
    const out: { section: number; start: number; end: number }[] = [];
    for (const section of sections) {
      const text = this.index(section).text.toLowerCase();
      for (let h = text.indexOf(head); h >= 0; h = text.indexOf(head, h + 1)) {
        const t = text.indexOf(tail, h + head.length - edge);
        if (t < 0) break;
        const length = t + tail.length - h;
        if (length >= lower.length * 0.7 && length <= lower.length * 1.3)
          out.push({ section, start: h, end: h + length });
      }
    }
    return out;
  }

  find(quote: string, near: number): { start: Locator; end: Locator } | null {
    if (!quote) return null;
    const all = Array.from({ length: this.sectionCount }, (_, i) => i);
    const around = sectionAt(this.book.sectionChars, near).section;
    const nearby = [around - 1, around, around + 1].filter((s) => s >= 0 && s < this.sectionCount);
    const matches = this.exact(quote, all);
    const candidates = matches.length > 0 ? matches : this.fuzzy(quote, nearby);
    let best: (typeof candidates)[number] | undefined;
    let distance = Number.POSITIVE_INFINITY;
    for (const c of candidates) {
      const d = Math.abs(this.fraction(c.section, c.start) - near);
      if (d < distance) {
        distance = d;
        best = c;
      }
    }
    if (!best) return null;
    const { at } = this.index(best.section);
    const first = at[best.start];
    const last = at[best.end - 1];
    if (!first || !last) return null;
    return {
      start: { section: best.section, block: first.block, offset: first.offset },
      end: { section: best.section, block: last.block, offset: last.offset + 1 },
    };
  }
}

const PLACE_QUOTE = 80;

export interface Reattached {
  annotations: Annotation[];
  found: number;
  orphans: number;
  locator: Locator | undefined;
  progress: number;
}

export function reattach(
  annotations: Annotation[],
  place: { locator: Locator | undefined; progress: number },
  before: BookText,
  after: BookText,
): Reattached {
  const old = new Finder(before);
  const next = new Finder(after);
  let found = 0;
  const moved = annotations.map((a): Annotation => {
    const near = old.fractionOf(a.anchor.start);
    const quote = plainText(a.quote).replace(/…$/, "").trim();
    const anchor =
      next.find(quote, near) ?? (a.kind === "bookmark" ? next.find(old.textAt(a.anchor.start, 60), near) : null);
    if (!anchor) return { ...a, orphan: true };
    found++;
    const { orphan: _, ...rest } = a;

    const placed = a.kind === "bookmark" ? { start: anchor.start, end: anchor.start } : anchor;
    return { ...rest, anchor: placed, section: placed.start.section };
  });

  let locator: Locator | undefined;
  let progress = place.progress;
  if (place.locator) {
    const near = old.fractionOf(place.locator);
    locator = next.find(old.textAt(place.locator, PLACE_QUOTE), near)?.start ?? next.locatorAt(near);
    progress = next.fractionOf(locator);
  }
  return { annotations: moved, found, orphans: annotations.length - found, locator, progress };
}
