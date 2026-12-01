import type { ImportedBook } from "../model";
import { decodeHtml, importArticle } from "./article";
import { bookFromHtml } from "./document";
import { markdownToHtml } from "./markdown";
import { decodeText } from "./txt";

export async function importHtmlFile(bytes: Uint8Array, fileName: string): Promise<ImportedBook> {
  const html = decodeHtml(bytes, "");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const address =
    doc.querySelector('meta[property="og:url"]')?.getAttribute("content") ??
    doc.querySelector('link[rel="canonical"]')?.getAttribute("href");
  const page = address && /^https?:\/\//i.test(address) ? address : undefined;
  if (page) {
    return importArticle(html, page, async (src) =>
      src.startsWith("data:") ? fetch(src).then((r) => r.blob()) : undefined,
    );
  }
  return bookFromHtml(doc, { fileName });
}

export async function importMarkdown(bytes: Uint8Array, fileName: string): Promise<ImportedBook> {
  const html = markdownToHtml(decodeText(bytes));
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, "text/html");
  return bookFromHtml(doc, { fileName });
}
