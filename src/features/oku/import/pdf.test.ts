import { readFileSync } from "node:fs";
import { GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { beforeAll, describe, expect, it } from "vitest";
import { type Block, blockText } from "../model";
import { importPdf } from "./pdf";
import { type PdfItem, reflow } from "./pdfReflow";

const kinds = (blocks: Block[]) =>
  blocks.map((b) => `${b.type === "heading" ? `h${b.level}` : b.type}: ${blockText(b)}`);
const item = (text: string, x: number, y: number, size = 11): PdfItem => ({
  text,
  x,
  y,
  size,
  width: text.length * size * 0.5,
  eol: true,
});

describe("reflow", () => {
  it("joins lines into paragraphs at gaps, indents and short sentence-ending lines", () => {
    const page = [
      item("A Heading", 72, 720, 18),
      item("The first paragraph starts here and runs on across", 90, 690),
      item("a full line that is set as wide as the column is.", 72, 676),
      item("A second one, indented, that goes on across the", 90, 662),
      item("line and ends short.", 72, 648),
      item("After a gap, a third.", 72, 610),
      item("• a bullet", 72, 596),
    ];
    expect(kinds(reflow([page]).blocks)).toEqual([
      "h1: A Heading",
      "paragraph: The first paragraph starts here and runs on across a full line that is set as wide as the column is.",
      "paragraph: A second one, indented, that goes on across the line and ends short.",
      "paragraph: After a gap, a third.",
      "listItem: a bullet",
    ]);
  });

  it("joins hyphenated words, keeps real hyphens, and runs a paragraph across pages", () => {
    const pages = [
      [item("A long sentence about a won-", 72, 700), item("derful well-", 72, 686), item("Known place and", 72, 672)],
      [item("so it goes on.", 72, 700)],
    ];
    const { blocks, pageStarts } = reflow(pages);
    expect(kinds(blocks)).toEqual([
      "paragraph: A long sentence about a wonderful well- Known place and so it goes on.",
    ]);
    expect(pageStarts).toEqual([0, 0]);
  });

  it("drops running heads and page numbers", () => {
    const pages = [1, 2, 3, 4].map((n) => [
      item("THE BOOK", 230, 750, 9),
      item(`Text on page ${n} that is long enough to be the body text of the page.`, 72, 700),
      item(String(n), 300, 50, 9),
    ]);
    expect(kinds(reflow(pages).blocks).join("\n")).not.toMatch(/THE BOOK|: \d$/);
  });
});

describe("importPdf", () => {
  beforeAll(() => {
    GlobalWorkerOptions.workerSrc = import.meta.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  });

  it("imports a book-like PDF: outline, headings, paragraphs across pages, no running heads", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("../../../../tests/fixtures/alice.pdf", import.meta.url)));
    const book = await importPdf(bytes, "alice.pdf");
    expect(book.title).toBe("Alice’s Adventures in Wonderland");
    expect(book.author).toBe("Lewis Carroll");
    expect(book.toc.map((e) => e.title)).toEqual(["CHAPTER I. Down the Rabbit-Hole", "CHAPTER II. The Pool of Tears"]);
    const blocks = book.sections.flatMap((s) => s.blocks);
    const text = kinds(blocks);
    expect(text.filter((t) => t.startsWith("h"))).toEqual([
      "h1: CHAPTER I. Down the Rabbit-Hole",
      "h1: CHAPTER II. The Pool of Tears",
    ]);
    expect(text.filter((t) => t.startsWith("paragraph"))).toHaveLength(5);
    expect(text.join("\n")).not.toMatch(/ALICE’S ADVENTURES|won- dered|wondered\b.*\bwondered/);
    expect(text.join("\n")).toContain("she ought to have wondered at this");
    expect(book.toc[1]?.locator.section).toBe(1);
  });

  it("refuses files that aren't PDFs", async () => {
    await expect(
      importPdf(new TextEncoder().encode("%PDF-1.4 broken") as Uint8Array<ArrayBuffer>, "x.pdf"),
    ).rejects.toThrow(/corrupt/);
  });
});
