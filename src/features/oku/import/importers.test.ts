import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { type Block, blockText, ImportError, type ImportedBook, SECTION_CHARS } from "../model";
import { importEpub } from "./epub";
import { decodeText, importTxt } from "./txt";
import { ZipReader } from "./zip";

beforeAll(() => {
  globalThis.DOMParser = new JSDOM("").window.DOMParser;
});

const fixture = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../../../../tests/fixtures/${name}`, import.meta.url)));

function show(block: Block): string {
  if (!("runs" in block)) return `${block.type}: ${blockText(block).slice(0, 80)}`;
  const text = block.runs
    .map((r) => {
      let t = r.text;
      if (r.marks?.includes("i")) t = `_${t}_`;
      if (r.marks?.includes("b")) t = `*${t}*`;
      if (r.note) t = `[^${t}]`;
      else if (r.to || r.href) t = `[${t}]`;
      return t;
    })
    .join("");
  const kind = block.type === "heading" ? `h${block.level}` : block.type;
  return `${kind}: ${text.replace(/\n/g, " ⏎ ").replace(/ /g, " ").slice(0, 120)}`;
}

function digest(book: ImportedBook) {
  const blockAt = (l: { section: number; block: number }) => book.sections[l.section]?.blocks[l.block];
  return {
    title: book.title,
    author: book.author,
    lang: book.lang,
    cover: book.cover && `${book.cover.type} ${book.cover.size}`,
    charCount: book.charCount,
    sectionCount: book.sections.length,
    tocCount: book.toc.length,
    toc: book.toc
      .slice(0, 12)
      .map(
        (e) =>
          `${"  ".repeat(e.depth)}${e.title} → ${e.locator.section}:${e.locator.block} ${blockAt(e.locator)?.type}`,
      ),
    sectionTitles: book.sections.slice(0, 12).map((s) => s.title ?? "—"),
    openings: book.toc.slice(0, 4).map((e) => {
      const section = book.sections[e.locator.section];
      return section?.blocks.slice(e.locator.block, e.locator.block + 4).map(show);
    }),
  };
}

function checkInvariants(book: ImportedBook) {
  for (const section of book.sections) {
    const size = section.blocks.reduce((n, b) => n + blockText(b).length, 0);
    const largest = Math.max(...section.blocks.map((b) => blockText(b).length));
    expect(size <= SECTION_CHARS || section.blocks.length === 1 || largest > SECTION_CHARS / 2).toBe(true);
  }
  for (const entry of book.toc) expect(book.sections[entry.locator.section]?.blocks[entry.locator.block]).toBeDefined();
  const runs = book.sections.flatMap((s) => s.blocks.flatMap((b) => ("runs" in b ? b.runs : [])));
  expect(runs.some((r) => "ref" in r)).toBe(false);
  expect(runs.some((r) => /Project Gutenberg(™)? License/i.test(r.text))).toBe(false);
}

describe("TXT", () => {
  it("decodes UTF-8, BOMs and Turkish Windows-1254", () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0xc5, 0x9f]))).toBe("ş");
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x5f, 0x01]))).toBe("ş");
    expect(decodeText(new Uint8Array([0xfe, 0xf0, 0xfd, 0xdd]))).toBe("şğıİ");
  });

  it("imports Gutenberg's Alice", () => {
    const book = importTxt(fixture("alice.txt"), "alice.txt");
    checkInvariants(book);
    expect(digest(book)).toMatchSnapshot();
  });

  it("keeps verse lines and the contents list, joins wrapped prose", () => {
    const blocks = importTxt(fixture("alice.txt"), "alice.txt").sections.flatMap((s) => s.blocks);
    const poem = blocks.find((b) => blockText(b).startsWith("“How doth the little crocodile"));
    expect(blockText(poem ?? { type: "rule" })).toBe(
      "“How doth the little crocodile\n    Improve his shining tail,\nAnd pour the waters of the Nile\n    On every golden scale!",
    );
    const prose = blocks.find((b) => blockText(b).startsWith("Alice was beginning"));
    expect(blockText(prose ?? { type: "rule" })).not.toContain("\n");
  });

  it("imports Gutenberg's Moby-Dick", () => {
    const book = importTxt(fixture("moby-dick.txt"), "moby-dick.txt");
    checkInvariants(book);
    expect(digest(book)).toMatchSnapshot();
  });

  it("imports a hard-wrapped Windows-1254 Turkish file", () => {
    const book = importTxt(fixture("turkce-1254.txt"), "deniz.txt");
    checkInvariants(book);
    expect(book.title).toBe("deniz");
    expect(book.toc.map((e) => e.title)).toEqual(["Deniz Kıyısında Bir Yaz", "BİRİNCİ BÖLÜM", "İKİNCİ BÖLÜM"]);
    const blocks = book.sections.flatMap((s) => s.blocks).map(show);
    expect(blocks).toContain(
      "quote: Akşam iner iskeleye usulca, ⏎ Martılar susar, deniz yorgun, ⏎ Bir fener yanar uzakta, yalnız.",
    );
    expect(blocks.some((b) => b.startsWith("paragraph: Kasabada herkes birbirini tanırdı. Fırıncı Şükrü Usta"))).toBe(
      true,
    );
  });

  it("treats long unwrapped lines as paragraphs", () => {
    const text =
      "The first paragraph is a long line of text that was never wrapped by anyone, as is usual on the web.\nSecond paragraph, also a single long line of text that goes on for a while and is not wrapped at all.";
    const book = importTxt(new TextEncoder().encode(text), "notes.txt");
    expect(book.title).toBe("notes");
    expect(book.sections[0]?.blocks.map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
  });
});

describe("EPUB", () => {
  it("reads the zip directory", async () => {
    const zip = new ZipReader(fixture("alice.epub"));
    expect(zip.names()).toContain("OEBPS/content.opf");
    expect(await zip.text("mimetype")).toBe("application/epub+zip");
  });

  for (const name of ["alice", "moby-dick", "sherlock-holmes"]) {
    it(`imports ${name}.epub`, async () => {
      const book = await importEpub(fixture(`${name}.epub`));
      checkInvariants(book);
      expect(digest(book)).toMatchSnapshot();
    });
  }

  it("resolves notes and links, survives non-well-formed XHTML, flattens lists and quotes", async () => {
    const chapter = `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>
      <h1 id="start">One</h1>
      <p>Text&nbsp;with a note<a href="#n1" epub:type="noteref">1</a> and a <a href="two.xhtml#x">link</a>.</p>
      <blockquote><p>Quoted <em>words</em></p></blockquote>
      <ul><li>Item<ol><li>Nested</li></ol></li></ul>
      <pre>  code
  block</pre>
      <table><tr><th>A</th><td>B</td></tr></table>
      <span epub:type="pagebreak" id="p7">7</span>
      <aside epub:type="footnote" id="n1"><p>The note. <a href="#start" epub:type="backlink">↩</a></p></aside>
    </body></html>`;
    const two = `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>Two</h1><p id="x">Target</p></body></html>`;
    const book = await importEpub(epub({ "one.xhtml": chapter, "two.xhtml": two }));
    const blocks = book.sections.flatMap((s) => s.blocks);
    expect(blocks.map(show)).toEqual([
      "h1: One",
      "paragraph: Text with a note[^1] and a [link].",
      "quote: Quoted _words_",
      "listItem: Item",
      "listItem: Nested",
      "preformatted:   code\n  block",
      "table: A\tB",
      "footnote: The note.",
      "h1: Two",
      "paragraph: Target",
    ]);
    const runs = blocks[1]?.type === "paragraph" ? blocks[1].runs : [];
    expect(runs.find((r) => r.text === "1")?.note).toEqual({ section: 0, block: 7, offset: 0 });
    expect(runs.find((r) => r.text === "link")?.to).toEqual({ section: 0, block: 9, offset: 0 });
    expect(blocks[1] && blockText(blocks[1])).toContain("Text with");
    expect(blocks[4]).toMatchObject({ depth: 2, ordered: true });
  });

  it("refuses DRM, fixed layout and non-EPUB files", async () => {
    const code = (p: Promise<unknown>) =>
      p.then(
        () => "ok",
        (e: unknown) => (e instanceof ImportError ? e.code : e),
      );
    const page = `<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Hi</p></body></html>`;
    const drm = epub(
      { "one.xhtml": page },
      { "META-INF/encryption.xml": encryption("http://www.w3.org/2001/04/xmlenc#aes128-cbc") },
    );
    expect(await code(importEpub(drm))).toBe("drm");
    const fonts = epub(
      { "one.xhtml": page },
      { "META-INF/encryption.xml": encryption("http://www.idpf.org/2008/embedding") },
    );
    expect(await code(importEpub(fonts))).toBe("ok");
    const fixed = epub({ "one.xhtml": page }, {}, '<meta property="rendition:layout">pre-paginated</meta>');
    expect(await code(importEpub(fixed))).toBe("fixed-layout");
    expect(await code(importEpub(new Uint8Array(new TextEncoder().encode("plain text, not a zip"))))).toBe("not-epub");
  });
});

function epub(docs: Record<string, string>, extra: Record<string, string> = {}, meta = ""): Uint8Array<ArrayBuffer> {
  const names = Object.keys(docs);
  const opf = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Test</dc:title>${meta}</metadata>
    <manifest>${names.map((n, i) => `<item id="d${i}" href="${n}" media-type="application/xhtml+xml"/>`).join("")}</manifest>
    <spine>${names.map((_, i) => `<itemref idref="d${i}"/>`).join("")}</spine></package>`;
  const container = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0">
    <rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;
  return makeZip({
    mimetype: "application/epub+zip",
    "META-INF/container.xml": container,
    "content.opf": opf,
    ...docs,
    ...extra,
  });
}

function encryption(algorithm: string): string {
  return `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
    <enc:EncryptedData><enc:EncryptionMethod Algorithm="${algorithm}"/></enc:EncryptedData></encryption>`;
}

function makeZip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = encoder.encode(name);
    const data = encoder.encode(content);
    const local = new Uint8Array(30 + n.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, n.length, true);
    local.set(n, 30);
    const entry = new Uint8Array(46 + n.length);
    const ev = new DataView(entry.buffer);
    ev.setUint32(0, 0x02014b50, true);
    ev.setUint32(20, data.length, true);
    ev.setUint32(24, data.length, true);
    ev.setUint16(28, n.length, true);
    ev.setUint32(42, offset, true);
    entry.set(n, 46);
    parts.push(local, data);
    directory.push(entry);
    offset += local.length + data.length;
  }
  const directorySize = directory.reduce((sum, d) => sum + d.length, 0);
  const end = new Uint8Array(22);
  const dv = new DataView(end.buffer);
  dv.setUint32(0, 0x06054b50, true);
  dv.setUint16(8, directory.length, true);
  dv.setUint16(10, directory.length, true);
  dv.setUint32(12, directorySize, true);
  dv.setUint32(16, offset, true);
  const all = [...parts, ...directory, end];
  const out = new Uint8Array(all.reduce((sum, p) => sum + p.length, 0));
  let p = 0;
  for (const part of all) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}
