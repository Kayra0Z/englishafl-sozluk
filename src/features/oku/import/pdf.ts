import {
  GlobalWorkerOptions,
  getDocument,
  InvalidPDFException,
  PasswordException,
  type PDFDocumentProxy,
} from "pdfjs-dist/legacy/build/pdf.mjs";
import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";
import { tOf } from "../../../lib/i18n";
import {
  buildSections,
  countChars,
  ImportError,
  type ImportedBook,
  type TocEntry,
  titleSections,
  yieldToMain,
} from "../model";
import { SHELF } from "../strings";
import { type PdfItem, reflow } from "./pdfReflow";

GlobalWorkerOptions.workerSrc = workerUrl;

const MIN_CHARS_PER_PAGE = 40;

export async function importPdf(
  bytes: Uint8Array<ArrayBuffer>,
  fileName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportedBook> {
  const task = getDocument({ data: bytes, disableFontFace: true, verbosity: 0 });
  let pdf: PDFDocumentProxy;
  try {
    pdf = await task.promise;
  } catch (error) {
    void task.destroy();
    if (error instanceof PasswordException) throw new ImportError("password");

    const isWorker = !(error instanceof InvalidPDFException) && navigator.onLine === false;
    throw new ImportError(isWorker ? "pdf-offline" : "corrupt");
  }
  try {
    const pages: PdfItem[][] = [];
    let chars = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items: PdfItem[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = item.transform as number[];
        if (Math.abs(b) > Math.abs(a)) continue;
        items.push({
          text: item.str,
          x,
          y,
          size: Math.hypot(c, d) || item.height,
          width: item.width,
          eol: item.hasEOL,
        });
        chars += item.str.length;
      }
      pages.push(items);
      page.cleanup();
      onProgress?.(n, pdf.numPages);
      if (n % 4 === 0) await yieldToMain();
    }
    if (chars < pdf.numPages * MIN_CHARS_PER_PAGE) throw new ImportError("scanned");

    const { blocks, pageStarts } = reflow(pages);
    if (blocks.length === 0) throw new ImportError("scanned");

    const outline = await readOutline(pdf);
    const breaks = new Set(outline.filter((e) => e.depth === 0).map((e) => pageStarts[e.page] ?? 0));
    const { sections, locate } = buildSections(blocks, breaks);
    let toc: TocEntry[] = outline.map((e) => ({
      title: e.title,
      locator: locate(pageStarts[e.page] ?? 0),
      depth: e.depth,
    }));
    if (toc.length === 0) {
      toc = blocks.flatMap((block, i) =>
        block.type === "heading" && block.level <= 2
          ? [{ title: block.runs.map((r) => r.text).join(""), locator: locate(i), depth: block.level - 1 }]
          : [],
      );
    }
    titleSections(sections, toc);

    const { info } = await pdf.getMetadata().catch(() => ({ info: {} }));
    const meta = info as { Title?: unknown; Author?: unknown; Language?: unknown };
    const metaTitle = typeof meta.Title === "string" ? meta.Title.trim() : "";

    const isUsable = metaTitle && !/\.(docx?|pdf|indd|tex)$|^untitled|^microsoft word/i.test(metaTitle);
    const firstHeading = blocks.find((b) => b.type === "heading");
    const headingTitle = firstHeading && "runs" in firstHeading ? firstHeading.runs.map((r) => r.text).join("") : "";
    return {
      title: (isUsable ? metaTitle : "") || headingTitle || fileName.replace(/\.pdf$/i, "") || tOf(SHELF).untitledPdf,
      author: typeof meta.Author === "string" && meta.Author.trim() ? meta.Author.trim() : undefined,
      lang: typeof meta.Language === "string" ? meta.Language.slice(0, 2).toLowerCase() || undefined : undefined,
      toc,
      sections,
      charCount: countChars(sections),
    };
  } finally {
    void task.destroy();
  }
}

async function readOutline(pdf: PDFDocumentProxy) {
  const entries: { title: string; page: number; depth: number }[] = [];
  const outline = await pdf.getOutline().catch(() => null);
  const visit = async (nodes: NonNullable<typeof outline>, depth: number) => {
    for (const node of nodes) {
      const page = await pageOf(pdf, node.dest).catch(() => undefined);
      const title = node.title.replace(/\s+/g, " ").trim();
      if (page !== undefined && title) entries.push({ title, page, depth: Math.min(depth, 2) });
      if (node.items.length) await visit(node.items, depth + 1);
    }
  };
  if (outline) await visit(outline, 0);
  return entries;
}

async function pageOf(pdf: PDFDocumentProxy, dest: string | unknown[] | null): Promise<number | undefined> {
  const explicit = typeof dest === "string" ? await pdf.getDestination(dest) : dest;
  const target = explicit?.[0];
  if (typeof target === "number") return target;
  if (target && typeof target === "object" && "num" in target && "gen" in target) {
    return pdf.getPageIndex(target as { num: number; gen: number });
  }
  return undefined;
}
