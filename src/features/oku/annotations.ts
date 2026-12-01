import type { Annotation, Locator } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import type { HighlightColor } from "../../lib/settings";
import { plainText } from "./lookup";
import type { TocEntry } from "./model";
import { chapterAt, locatorOf, pointOffset, rangeBetween } from "./position";
import { SHELF } from "./strings";

export const HIGHLIGHT_COLORS: { color: HighlightColor }[] = [
  { color: "yellow" },
  { color: "green" },
  { color: "blue" },
  { color: "pink" },
];

export const colorOf = (a: Pick<Annotation, "color">): HighlightColor =>
  HIGHLIGHT_COLORS.find((c) => c.color === a.color)?.color ?? "yellow";

export type Anchor = Annotation["anchor"];

export function anchorFor(range: Range): Anchor | null {
  const from = pointOffset(range.startContainer, range.startOffset);
  const to = pointOffset(range.endContainer, range.endOffset);
  const start = from && locatorOf(from.block, from.offset);
  const end = to && locatorOf(to.block, to.offset);
  return start && end ? { start, end } : null;
}

const NOTE = "hl-note";
const supported = () => typeof CSS !== "undefined" && "highlights" in CSS;

export function drawAnnotations(root: Element, annotations: Annotation[]): Map<number, Range> {
  const ranges = new Map<number, Range>();
  if (!supported()) return ranges;
  const groups = new Map<string, Range[]>();
  const add = (name: string, range: Range) => groups.set(name, [...(groups.get(name) ?? []), range]);
  for (const a of annotations) {
    if (a.kind === "bookmark" || a.orphan) continue;
    const range = rangeBetween(root, a.anchor.start, a.anchor.end);
    if (!range) continue;
    ranges.set(a.id, range);
    add(`hl-${colorOf(a)}`, range);
    if (a.note) add(NOTE, range);
  }
  for (const name of [...HIGHLIGHT_COLORS.map((c) => `hl-${c.color}`), NOTE]) {
    const list = groups.get(name);
    if (list) CSS.highlights.set(name, new Highlight(...list));
    else CSS.highlights.delete(name);
  }
  return ranges;
}

export function clearAnnotations(): void {
  if (!supported()) return;
  for (const { color } of HIGHLIGHT_COLORS) CSS.highlights.delete(`hl-${color}`);
  CSS.highlights.delete(NOTE);
}

export function annotationAt(ranges: Map<number, Range>, node: Node, offset: number): number | undefined {
  let found: number | undefined;
  for (const [id, range] of ranges) if (range.isPointInRange(node, offset)) found = id;
  return found;
}

export function excerpt(text: string, max = 160): string {
  const plain = plainText(text);
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : max)}…`;
}

export interface AnnotationGroup {
  title?: string;
  annotations: Annotation[];
}

export function annotationGroups(toc: TocEntry[], annotations: Annotation[]): AnnotationGroup[] {
  const groups: AnnotationGroup[] = [];
  let chapter: number | undefined;
  let group: AnnotationGroup | undefined;
  for (const a of annotations) {
    if (a.kind === "bookmark" || a.orphan) continue;
    const at = chapterAt(toc, a.anchor.start);
    if (!group || at !== chapter) {
      group = { title: toc[at]?.title, annotations: [] };
      groups.push(group);
      chapter = at;
    }
    group.annotations.push(a);
  }
  const orphans = annotations.filter((a) => a.orphan && a.kind !== "bookmark");
  if (orphans.length > 0) groups.push({ title: tOf(SHELF).placeLost, annotations: orphans });
  return groups;
}

export function annotationsMarkdown(
  book: { title: string; author?: string; toc: TocEntry[] },
  annotations: Annotation[],
): string {
  const lines = [`# ${book.title}`];
  if (book.author) lines.push("", `*${book.author}*`);
  for (const group of annotationGroups(book.toc, annotations)) {
    if (group.title) lines.push("", `## ${group.title}`);
    for (const a of group.annotations) {
      lines.push("", `> ${plainText(a.quote)}`);
      if (a.note) lines.push("", a.note.trim());
    }
  }
  return `${lines.join("\n")}\n`;
}

export const sameBlock = (a: Locator, b: Locator) => a.section === b.section && a.block === b.block;
