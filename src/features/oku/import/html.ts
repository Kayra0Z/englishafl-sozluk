import type { Locator } from "../../../lib/db";
import type { Block, Mark, Run } from "../model";

const OPS = "http://www.idpf.org/2007/ops";

export type RawRun = Run & { ref?: string; isNote?: boolean };

export interface ConvertOptions {
  key: string;

  resolve: (href: string) => string | undefined;

  image: (src: string) => Blob | undefined;
}

const SKIP = new Set(["head", "script", "style", "template", "noscript", "title", "math", "audio", "video", "object"]);
const CONTAINERS = new Set([
  "body",
  "div",
  "p",
  "section",
  "article",
  "aside",
  "header",
  "footer",
  "main",
  "nav",
  "figure",
  "figcaption",
  "address",
  "center",
  "dl",
  "dt",
  "dd",
  "details",
  "summary",
  "hgroup",
  "caption",
]);
const MARKS: Record<string, Mark> = {
  i: "i",
  em: "i",
  cite: "i",
  dfn: "i",
  var: "i",
  b: "b",
  strong: "b",
  sup: "sup",
  sub: "sub",
  code: "code",
  kbd: "code",
  samp: "code",
  tt: "code",
};

interface Context {
  kind: "paragraph" | "quote" | "heading" | "listItem" | "footnote";
  level: 1 | 2 | 3 | 4 | 5 | 6;
  depth: number;
  ordered: boolean;
  marks: Mark[];
  href?: string;
  ref?: string;
  isNote?: boolean;
}

const ROOT: Context = { kind: "paragraph", level: 2, depth: 0, ordered: false, marks: [] };

export function resolveRefs(blocks: Block[], ids: ReadonlyMap<string, number>, locate: (index: number) => Locator) {
  for (const block of blocks) {
    if (!("runs" in block)) continue;
    for (const run of block.runs as RawRun[]) {
      if (run.ref === undefined) continue;
      const index = ids.get(run.ref);
      if (index !== undefined) {
        if (run.isNote) run.note = locate(index);
        else run.to = locate(index);
      }
      delete run.ref;
      delete run.isNote;
    }
  }
}

export class HtmlConverter {
  readonly blocks: Block[] = [];

  readonly ids = new Map<string, number>();

  readonly breaks = new Set<number>();
  private readonly targets: ReadonlySet<string>;
  private pending: string[] = [];
  private runs: RawRun[] = [];
  private options: ConvertOptions = { key: "", resolve: () => undefined, image: () => undefined };

  constructor(targets: ReadonlySet<string>) {
    this.targets = targets;
  }

  convert(body: Element, options: ConvertOptions) {
    this.options = options;
    this.pending.push(options.key);
    this.walkChildren(body, ROOT);
    this.flush(ROOT);
  }

  private walkChildren(el: Element, ctx: Context) {
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === 3) this.addText(node.nodeValue ?? "", ctx);
      else if (node.nodeType === 1) this.walk(node as Element, ctx);
    }
  }

  private walk(el: Element, ctx: Context) {
    const tag = el.localName.toLowerCase();
    if (SKIP.has(tag) || isHidden(el)) return;
    const types = epubTypes(el);

    if (tag === "br") return this.addText("\n", ctx, true);
    if (tag === "img") return this.addImage(el.getAttribute("src"), el.getAttribute("alt"), ctx);
    if (tag === "image") {
      const src = el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      return this.addImage(src, null, ctx);
    }
    if (tag === "svg") {
      for (const image of Array.from(el.getElementsByTagNameNS("*", "image"))) this.walk(image, ctx);
      return;
    }
    if (tag === "hr") {
      this.flush(ctx);
      this.mark(el);
      return this.emit({ type: "rule" });
    }
    if (tag === "pre") {
      this.flush(ctx);
      this.mark(el);
      const text = (el.textContent ?? "").replace(/^\n/, "").replace(/\s+$/, "");
      if (text) this.emit({ type: "preformatted", text });
      return;
    }
    if (tag === "table") {
      this.flush(ctx);
      this.mark(el);
      return this.addTable(el);
    }

    const isNote = types.some((t) => t === "footnote" || t === "endnote" || t === "rearnote" || t === "note");
    const block = isNote ? { kind: "footnote" as const } : blockContext(tag, ctx);
    if (block) {
      this.flush(ctx);
      this.mark(el);
      const inner: Context = { ...ctx, ...block, marks: [], href: undefined, ref: undefined, isNote: undefined };
      this.walkChildren(el, inner);
      this.flush(inner);
      return;
    }

    if (tag === "a" && types.includes("backlink")) return;
    this.mark(el);
    const inner = { ...ctx };
    const mark = MARKS[tag];
    if (mark && !ctx.marks.includes(mark)) inner.marks = [...ctx.marks, mark];
    const href = tag === "a" ? el.getAttribute("href") : null;
    if (href) {
      const ref = this.options.resolve(href);
      if (ref) {
        inner.ref = ref;
        inner.isNote = types.includes("noteref") || undefined;
      } else if (/^(https?|mailto):/i.test(href)) {
        inner.href = href;
      }
    }
    this.walkChildren(el, inner);
  }

  private mark(el: Element) {
    const id = el.getAttribute("id") ?? (el.localName === "a" ? el.getAttribute("name") : null);
    if (id) this.pending.push(`${this.options.key}#${id}`);
  }

  private addText(raw: string, ctx: Context, isBreak = false) {
    const text = isBreak ? raw : raw.replace(/[ \t\n\r\f]+/g, " ").replace(/­/g, "");
    if (!text) return;
    const last = this.runs[this.runs.length - 1];
    if (last && sameFormat(last, ctx)) {
      last.text += text;
      return;
    }
    const run: RawRun = { text };
    if (ctx.marks.length) run.marks = ctx.marks;
    if (ctx.href) run.href = ctx.href;
    if (ctx.ref) run.ref = ctx.ref;
    if (ctx.isNote) run.isNote = true;
    this.runs.push(run);
  }

  private addImage(src: string | null, alt: string | null, ctx: Context) {
    const image = src ? this.options.image(src) : undefined;
    if (!image) return;
    this.flush(ctx);
    this.emit(alt?.trim() ? { type: "image", image, alt: alt.trim() } : { type: "image", image });
  }

  private addTable(table: Element) {
    const rows: Run[][][] = [];
    for (const tr of Array.from(table.getElementsByTagNameNS("*", "tr"))) {
      const cells = Array.from(tr.children).filter((c) => c.localName === "td" || c.localName === "th");
      rows.push(cells.map((cell) => [{ text: (cell.textContent ?? "").replace(/\s+/g, " ").trim() }]));
    }
    if (rows.some((row) => row.some((cell) => cell[0]?.text))) this.emit({ type: "table", rows });
  }

  private flush(ctx: Context) {
    const runs = trimRuns(this.runs);
    this.runs = [];
    if (runs.length === 0) return;
    switch (ctx.kind) {
      case "heading":
        for (const run of runs) run.text = run.text.replace(/\n{2,}/g, "\n");
        return this.emit({ type: "heading", level: ctx.level, runs });
      case "listItem":
        return this.emit({ type: "listItem", runs, depth: ctx.depth, ordered: ctx.ordered });
      case "footnote":
        return this.emit({ type: "footnote", runs });
      case "quote":
        return this.emit({ type: "quote", runs });
      default:
        return this.emit({ type: "paragraph", runs });
    }
  }

  private emit(block: Block) {
    const index = this.blocks.length;
    for (const key of this.pending) {
      if (!this.ids.has(key)) this.ids.set(key, index);
      if (this.targets.has(key)) this.breaks.add(index);
    }
    this.pending = [];
    this.blocks.push(block);
  }
}

function blockContext(tag: string, ctx: Context): Partial<Context> | undefined {
  const heading = /^h([1-6])$/.exec(tag);
  if (heading) return { kind: "heading", level: Number(heading[1]) as Context["level"] };
  if (tag === "blockquote") return { kind: ctx.kind === "footnote" ? "footnote" : "quote" };
  if (tag === "ul" || tag === "ol") return { depth: ctx.depth + 1, ordered: tag === "ol" };
  if (tag === "li") return { kind: ctx.kind === "footnote" ? "footnote" : "listItem" };
  if (CONTAINERS.has(tag)) return {};
  return undefined;
}

function sameFormat(run: RawRun, ctx: Context): boolean {
  return (
    run.href === ctx.href &&
    run.ref === ctx.ref &&
    Boolean(run.isNote) === Boolean(ctx.isNote) &&
    (run.marks ?? []).join() === ctx.marks.join()
  );
}

function trimRuns(runs: RawRun[]): RawRun[] {
  if (!runs.some((r) => /[^\s]/.test(r.text))) return [];
  for (const run of runs) run.text = run.text.replace(/ *\n */g, "\n");
  const first = runs[0];
  const last = runs[runs.length - 1];
  if (first) first.text = first.text.replace(/^[ \n]+/, "");
  if (last) last.text = last.text.replace(/[ \n]+$/, "");
  return runs.filter((r) => r.text);
}

function epubTypes(el: Element): string[] {
  const value = el.getAttributeNS(OPS, "type") ?? el.getAttribute("epub:type") ?? "";
  const role = el.getAttribute("role")?.replace(/^doc-/, "") ?? "";
  return `${value} ${role}`.split(/\s+/).filter(Boolean);
}

function isHidden(el: Element): boolean {
  if (el.hasAttribute("hidden")) return true;
  if (epubTypes(el).includes("pagebreak")) return true;
  return /\bpg-boilerplate\b/.test(el.getAttribute("class") ?? "");
}
