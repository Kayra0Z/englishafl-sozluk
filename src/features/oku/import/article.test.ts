import { JSDOM } from "jsdom";
import { beforeAll, describe, expect, it } from "vitest";
import { blockText, ImportError } from "../model";
import { decodeHtml, importArticle } from "./article";

beforeAll(() => {
  globalThis.DOMParser = new JSDOM("").window.DOMParser;
});

const paragraph = (n: number) =>
  `<p>Paragraph ${n} of the story, long enough to read as article text rather than navigation or a caption. ` +
  `It keeps going for a while, with <em>some emphasis</em> and <a href="/related">a link</a> in it.</p>`;

const PAGE = `<!doctype html><html lang="en-GB"><head><title>The Long Walk | Example Times</title>
<meta property="og:site_name" content="Example Times">
<meta property="article:published_time" content="2026-03-14T09:00:00Z"></head>
<body><nav><a href="/">Home</a> <a href="/world">World</a></nav>
<article><h1>The Long Walk</h1><p class="byline">By Jane Doe</p>
${[1, 2, 3].map(paragraph).join("")}<h2>On the road</h2>${[4, 5].map(paragraph).join("")}
<figure><img src="/img/road.jpg" alt="A road"></figure>${paragraph(6)}<p><a href="#top">Back to top</a></p></article>
<footer>© Example Times · <a href="/privacy">Privacy</a></footer></body></html>`;

describe("importArticle", () => {
  it("keeps the article, drops the page around it, and opens with the title and where it's from", async () => {
    const fetched: string[] = [];
    const book = await importArticle(PAGE, "https://example.com/2026/long-walk", async (src) => {
      fetched.push(src);
      return new Blob(["x"], { type: "image/jpeg" });
    });
    const blocks = book.sections.flatMap((s) => s.blocks);
    const text = blocks.map((b) => `${b.type}: ${blockText(b)}`);
    expect(book.title).toBe("The Long Walk");
    expect(book.author).toBe("Jane Doe");
    expect(book.lang).toBe("en");
    expect(book.source).toBe("https://example.com/2026/long-walk");
    expect(text[0]).toBe("heading: The Long Walk");
    expect(text[1]).toMatch(/^paragraph: Example Times · Jane Doe · 14 Mart 2026$/);
    expect(text.join("\n")).not.toMatch(/Home|Privacy|World/);
    expect(text.filter((t) => t.startsWith("paragraph: Paragraph"))).toHaveLength(6);
    expect(fetched).toEqual(["https://example.com/img/road.jpg"]);
    expect(blocks.some((b) => b.type === "image")).toBe(true);
    expect(book.toc.map((e) => e.title)).toEqual(["On the road"]);
    const link = blocks.flatMap((b) => ("runs" in b ? b.runs : [])).find((r) => r.text === "a link");
    expect(link?.href).toBe("https://example.com/related");
  });

  it("ignores cookie banners and other pop-ups", async () => {
    const banner = `<div id="cookie-banner" role="dialog"><p>We use cookies to improve your experience. ${"Accept all cookies to continue reading this site, or manage your choices. ".repeat(6)}</p><button>Accept</button></div>`;
    const book = await importArticle(
      PAGE.replace("<body>", `<body>${banner}`),
      "https://example.com/a",
      async () => undefined,
    );
    const text = book.sections.flatMap((s) => s.blocks.map(blockText)).join("\n");
    expect(text).not.toMatch(/cookies/);
    expect(text).toContain("Paragraph 6 of the story");
  });

  it("leaves out an image whose address is broken instead of failing the page", async () => {
    const page = PAGE.replace(
      '<img src="/img/road.jpg" alt="A road">',
      '<img src="http://" alt="x"><img src="//" alt="y">',
    );
    const fetched: string[] = [];
    const book = await importArticle(page, "https://example.com/a", async (src) => {
      fetched.push(src);
      return undefined;
    });
    expect(fetched).toEqual([]);
    expect(book.sections.flatMap((s) => s.blocks.map(blockText)).join(" ")).toContain("Paragraph 6 of the story");
  });

  it("falls back to the page's own text when there's no article to find", async () => {
    const lines = [
      "Opening hours",
      "Monday to Friday, nine to five, and on Saturdays until noon.",
      "Closed on public holidays and during the first week of the new year for the yearly stocktaking.",
    ];
    const page = `<html><head><title>Hours | Corner Shop</title></head><body><header><a href="/">Corner Shop</a></header><nav><a href="/x">X</a></nav>${lines.map((l) => `<div>${l}</div>`).join("")}<footer>© Corner Shop</footer></body></html>`;
    const book = await importArticle(page, "https://shop.example/hours", async () => undefined);
    const text = book.sections.flatMap((s) => s.blocks.map(blockText));
    expect(book.title).toBe("Hours | Corner Shop");
    expect(text.slice(2)).toEqual(lines);
  });

  it("says a page with no article can't be read", async () => {
    const page = `<html><body><nav><a href="/a">A</a></nav><p>Sign in to continue.</p></body></html>`;
    await expect(importArticle(page, "https://example.com/", async () => undefined)).rejects.toEqual(
      new ImportError("unreadable"),
    );
  });
});

describe("decodeHtml", () => {
  it("uses the charset the server or the page names", () => {
    const latin5 = new Uint8Array([0x3c, 0x70, 0x3e, 0xfe, 0xf0, 0xdd]);
    expect(decodeHtml(latin5, "text/html; charset=windows-1254")).toBe("<p>şğİ");
    const meta = new TextEncoder().encode('<meta charset="utf-8"><p>ğ');
    expect(decodeHtml(meta, "text/html")).toBe('<meta charset="utf-8"><p>ğ');
  });
});
