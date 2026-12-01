import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { blockText, ImportError, type ImportedBook } from "../model";
import { importDocx } from "./docx";
import { importFb2 } from "./fb2";
import { importHtmlFile, importMarkdown } from "./htmlFile";
import { markdownToHtml } from "./markdown";
import { importMobi, palmDocDecompress, trailingSize } from "./mobi";

beforeAll(() => {
  globalThis.DOMParser = new JSDOM("").window.DOMParser;
});

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/${name}`, import.meta.url)));

function expectAlice(book: ImportedBook) {
  expect(book.title).toBe("Alice's Adventures in Wonderland");
  expect(book.toc.map((e) => e.title)).toEqual([
    "CHAPTER I. Down the Rabbit-Hole",
    "CHAPTER II. The Pool of Tears",
    "CHAPTER III. A Caucus-Race and a Long Tale",
  ]);

  for (const [i, entry] of book.toc.entries()) {
    if (i > 0) expect(entry.locator.block).toBe(0);
    expect(book.sections[entry.locator.section]?.blocks[entry.locator.block]?.type).toBe("heading");
  }
  const text = book.sections.flatMap((s) => s.blocks.map(blockText)).join("\n");
  expect(text).toContain("Alice was beginning to get very tired of sitting by her sister on the bank");
  expect(text).toContain("Curiouser and curiouser!");
  expect(book.charCount).toBeGreaterThan(25_000);
}

const italicOf = (book: ImportedBook) =>
  book.sections.some((s) => s.blocks.some((b) => "runs" in b && b.runs.some((r) => r.marks?.includes("i"))));

describe("document importers (the corpus's Alice, chapters I–III)", () => {
  it("reads Markdown: headings, emphasis, a rule and lists", async () => {
    const book = await importMarkdown(fixture("alice.md"), "alice.md");
    expectAlice(book);
    expect(italicOf(book)).toBe(true);
    const blocks = book.sections.flatMap((s) => s.blocks);
    expect(blocks.some((b) => b.type === "rule")).toBe(true);
    expect(blocks.filter((b) => b.type === "listItem")).toHaveLength(3);
  });

  it("reads an HTML document with its data: image", async () => {
    const book = await importHtmlFile(fixture("alice.html"), "alice.html");
    expectAlice(book);
    expect(book.lang).toBe("en");
    expect(book.sections[0]?.blocks.some((b) => b.type === "image")).toBe(true);
  });

  it("reads FB2: author, language, cover, sections and a note", async () => {
    const book = await importFb2(fixture("alice.fb2"), "alice.fb2");
    expectAlice(book);
    expect(book.author).toBe("Lewis Carroll");
    expect(book.lang).toBe("en");
    expect(book.cover?.type).toBe("image/png");
    const runs = book.sections.flatMap((s) => s.blocks.flatMap((b) => ("runs" in b ? b.runs : [])));
    expect(runs.some((r) => r.note !== undefined)).toBe(true);
    expect(italicOf(book)).toBe(true);
  });

  it("reads DOCX: localized heading styles, italics, a list and a footnote", async () => {
    const book = await importDocx(fixture("alice.docx") as Uint8Array<ArrayBuffer>, "alice.docx");
    expectAlice(book);
    expect(book.author).toBe("Lewis Carroll");
    expect(italicOf(book)).toBe(true);
    const blocks = book.sections.flatMap((s) => s.blocks);
    expect(blocks.filter((b) => b.type === "listItem")).toHaveLength(2);
    expect(blocks.some((b) => b.type === "footnote")).toBe(true);
  });

  it("reads MOBI: PalmDOC text, EXTH metadata, its image and cover", async () => {
    const book = await importMobi(fixture("alice.mobi"), "alice.mobi");
    expectAlice(book);
    expect(book.author).toBe("Lewis Carroll");
    expect(book.lang).toBe("en");
    expect(book.cover?.type).toBe("image/png");
    expect(book.sections[0]?.blocks.some((b) => b.type === "image")).toBe(true);
  });

  it("refuses a Kindle file with DRM, saying so", async () => {
    const bytes = fixture("alice.mobi");
    const record0 = new DataView(bytes.buffer, bytes.byteOffset).getUint32(78);
    bytes[record0 + 13] = 2;
    await expect(importMobi(bytes, "alice.mobi")).rejects.toEqual(new ImportError("drm"));
  });
});

describe("markdownToHtml", () => {
  it("escapes HTML and keeps code as written", () => {
    expect(markdownToHtml("a <b> & `x*y*`")).toBe("<p>a &lt;b&gt; &amp; <code>x*y*</code></p>");
  });

  it("knows underlined headings, quotes and fenced code", () => {
    expect(markdownToHtml("Title\n=====\n\n> said\n\n```\n<x>\n```")).toBe(
      "<h1>Title</h1>\n<blockquote><p>said</p></blockquote>\n<pre>&lt;x&gt;</pre>",
    );
  });

  it("leaves underscores inside words alone", () => {
    expect(markdownToHtml("snake_case_name and _this_")).toBe("<p>snake_case_name and <em>this</em></p>");
  });
});

describe("PalmDOC", () => {
  it("expands literals, space pairs and copies back", () => {
    const out = palmDocDecompress(new Uint8Array([0x61, 0x62, 0xe3, 0x80, 0x18, 0x02, 0xc3, 0xa9]));
    expect(new TextDecoder().decode(out)).toBe("ab cb cé");
  });

  it("finds the trailing bytes a record carries", () => {
    expect(trailingSize(new Uint8Array([0x41, 0x42, 0x01]), 1)).toBe(2);

    expect(trailingSize(new Uint8Array([0x41, 0x00, 0x00, 0x83]), 2)).toBe(3);
  });
});
