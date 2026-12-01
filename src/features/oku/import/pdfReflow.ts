import type { Block } from "../model";

export interface PdfItem {
  text: string;
  x: number;
  y: number;
  size: number;
  width: number;

  eol: boolean;
}

interface Line {
  text: string;
  x0: number;
  x1: number;
  y: number;
  size: number;
}

export interface Reflowed {
  blocks: Block[];

  pageStarts: number[];
}

const TERMINAL = /([.!?…]["”’»)]?|:)$/;
const BULLET = /^([•◦▪‣·\-–]|\d{1,3}[.)])\s+/;

export function reflow(pages: PdfItem[][]): Reflowed {
  const lines = pages.map(toLines);
  dropRunningLines(lines);
  const all = lines.flat();
  const body = bodySize(all);
  const spacing = lineSpacing(lines, body);

  const blocks: Block[] = [];
  const pageStarts: number[] = [];
  let para: { text: string; size: number; kind: "paragraph" | "listItem" | "heading" } | undefined;
  const flush = () => {
    if (!para) return;
    const text = para.text.replace(/\s+/g, " ").trim();
    if (text) {
      if (para.kind === "heading") {
        const level = para.size >= body * 1.6 ? 1 : para.size >= body * 1.3 ? 2 : 3;
        blocks.push({ type: "heading", level, runs: [{ text }] });
      } else if (para.kind === "listItem") {
        blocks.push({ type: "listItem", depth: 1, ordered: /^\d/.test(text), runs: [{ text }] });
      } else {
        blocks.push({ type: "paragraph", runs: [{ text }] });
      }
    }
    para = undefined;
  };

  for (const pageLines of lines) {
    pageStarts.push(blocks.length);

    const bodyLines = pageLines.filter((l) => Math.abs(l.size - body) <= body * 0.15);
    const right = Math.max(...bodyLines.map((l) => l.x1), 0);
    const left = Math.min(...bodyLines.map((l) => l.x0));
    let previous: Line | undefined;
    for (const line of pageLines) {
      const isHeading = line.size >= body * 1.2 && line.text.length < 150;
      const isBullet = BULLET.test(line.text);
      let isNew = !para;
      if (para && previous) {
        const gap = previous.y - line.y;
        if (isHeading !== (para.kind === "heading")) isNew = true;
        else if (Math.abs(line.size - para.size) > para.size * 0.15) isNew = true;
        else if (gap > spacing * 1.4) isNew = true;
        else if (isBullet) isNew = true;
        else if (!isHeading && gap > 0 && line.x0 - previous.x0 > line.size * 0.8) isNew = true;
        else if (!isHeading && previous.x1 < right - line.size * 3 && TERMINAL.test(previous.text)) isNew = true;
      } else if (para && !previous) {
        const isIndented = line.x0 - left > line.size * 0.8;
        const startsSentence = TERMINAL.test(para.text.trimEnd()) && /^[\p{Lu}"“‘«(]/u.test(line.text);
        isNew = isHeading || isBullet || para.kind === "heading" || isIndented || startsSentence;
      }
      if (isNew) {
        flush();
        if (!previous) pageStarts[pageStarts.length - 1] = blocks.length;
        para = {
          text: isBullet ? line.text.replace(BULLET, (m) => (/^\d/.test(m) ? m : "")) : line.text,
          size: line.size,
          kind: isHeading ? "heading" : isBullet ? "listItem" : "paragraph",
        };
      } else if (para) {
        para.text = join(para.text, line.text);
      }
      previous = line;
    }
  }
  flush();
  return { blocks, pageStarts: pageStarts.map((start) => Math.min(start, Math.max(0, blocks.length - 1))) };
}

function join(text: string, next: string): string {
  if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(next)) return text.slice(0, -1) + next;
  return `${text} ${next}`;
}

function toLines(items: PdfItem[]): Line[] {
  const lines: Line[] = [];
  let line: Line | undefined;
  for (const item of items) {
    const text = item.text.replace(/\s+/g, " ");
    if (text.trim()) {
      const size = item.size || 1;
      const isSameLine =
        line !== undefined && Math.abs(item.y - line.y) <= Math.max(size, line.size) * 0.5 && item.x >= line.x1 - size;
      if (line && isSameLine) {
        const gap = item.x - line.x1;
        const spaced = gap > size * 0.15 && !line.text.endsWith(" ") && !text.startsWith(" ");
        line.text += (spaced ? " " : "") + text;
        line.x1 = Math.max(line.x1, item.x + item.width);
        line.size = Math.max(line.size, size);
      } else {
        line = { text, x0: item.x, x1: item.x + item.width, y: item.y, size };
        lines.push(line);
      }
    }
    if (item.eol) line = undefined;
  }
  for (const l of lines) l.text = l.text.trim();
  return lines.filter((l) => l.text);
}

const shape = (text: string) => text.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
const isPageNumber = (text: string) => /^[\W_]*(\d{1,4}|[ivxlcdm]{1,7})[\W_]*$/i.test(text);

function dropRunningLines(pages: Line[][]) {
  const edges = (lines: Line[]) => {
    const byY = [...lines].sort((a, b) => b.y - a.y);
    return new Set([...byY.slice(0, 2), ...byY.slice(-2)]);
  };
  const counts = new Map<string, number>();
  for (const lines of pages) {
    for (const s of new Set([...edges(lines)].map((l) => shape(l.text)))) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const threshold = Math.max(3, pages.length * 0.3);
  for (const [i, lines] of pages.entries()) {
    const edge = edges(lines);
    pages[i] = lines.filter(
      (l) => !edge.has(l) || !(isPageNumber(l.text) || (counts.get(shape(l.text)) ?? 0) >= threshold),
    );
  }
}

function bodySize(lines: Line[]): number {
  const weight = new Map<number, number>();
  for (const l of lines) {
    const size = Math.round(l.size * 2) / 2;
    weight.set(size, (weight.get(size) ?? 0) + l.text.length);
  }
  let best = 10;
  let most = 0;
  for (const [size, chars] of weight) {
    if (chars > most) {
      best = size;
      most = chars;
    }
  }
  return best;
}

function lineSpacing(pages: Line[][], body: number): number {
  const gaps: number[] = [];
  for (const lines of pages) {
    for (let i = 1; i < lines.length; i++) {
      const a = lines[i - 1];
      const b = lines[i];
      if (!a || !b || Math.abs(a.size - body) > body * 0.15 || Math.abs(b.size - body) > body * 0.15) continue;
      const gap = a.y - b.y;
      if (gap > 0 && gap < body * 3) gaps.push(gap);
    }
  }
  gaps.sort((x, y) => x - y);
  return gaps[Math.floor(gaps.length / 2)] ?? body * 1.2;
}
