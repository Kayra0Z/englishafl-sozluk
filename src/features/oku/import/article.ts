import { Readability } from "@mozilla/readability";
import { uiLocale } from "../../../lib/i18n";
import { buildSections, countChars, ImportError, type ImportedBook, type TocEntry, titleSections } from "../model";
import { HtmlConverter, resolveRefs } from "./html";
import { articleData, bodyParagraphs } from "./structured";

const MIN_CHARS = 300;
const MIN_PAGE_CHARS = 150;
const MAX_IMAGES = 40;

const POPUPS =
  'dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [id*="gdpr" i], [class*="gdpr" i], [id*="onetrust" i], [id*="didomi" i], [class*="newsletter" i], [class*="popup" i], [class*="modal" i]';

const CHROME =
  'script, style, noscript, template, svg, iframe, canvas, nav, header, footer, aside, form, button, select, input, textarea, [role="navigation"], [role="banner"], [role="contentinfo"], [role="search"], [hidden], [aria-hidden="true"]';

export function decodeHtml(bytes: Uint8Array, contentType: string): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 4096));
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

export function articleSignals(html: string, url: string): { amp?: string; isPaywalled: boolean } {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const href = doc.querySelector('link[rel="amphtml"]')?.getAttribute("href");
  const amp = href ? absoluteUrl(href, url) : "";
  return { ...(amp && amp !== url && { amp }), isPaywalled: articleData(ldScripts(doc)).isPaywalled };
}

const ldScripts = (doc: Document) =>
  [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent ?? "");

export async function importArticle(
  html: string,
  url: string,
  fetchImage: (src: string) => Promise<Blob | undefined>,
  { note }: { note?: string } = {},
): Promise<ImportedBook> {
  let data: ReturnType<typeof articleData> | undefined;
  const parse = () => {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const base = doc.createElement("base");
    base.href = url;
    doc.head.prepend(base);
    for (const popup of doc.body.querySelectorAll(POPUPS)) {
      if ((popup.textContent ?? "").length < (doc.body.textContent ?? "").length / 2) popup.remove();
    }
    data ??= articleData(ldScripts(doc));

    for (const selector of data.selectors) {
      try {
        for (const element of doc.querySelectorAll<HTMLElement>(selector)) {
          element.removeAttribute("hidden");
          element.removeAttribute("aria-hidden");
          element.style.removeProperty("display");
          element.style.removeProperty("visibility");
        }
      } catch {}
    }
    return doc;
  };
  const page = parse();
  const meta = (name: string) =>
    page.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute("content")?.trim() || undefined;
  const lang = page.documentElement.lang.trim().slice(0, 2).toLowerCase() || undefined;
  const published = meta("article:published_time") ?? page.querySelector("time[datetime]")?.getAttribute("datetime");

  const headings = page.querySelectorAll("h1");
  const h1 = headings.length === 1 ? (headings[0]?.textContent ?? "").replace(/\s+/g, " ").trim() : "";
  const found = new Readability(page, { charThreshold: MIN_CHARS }).parse();
  const foundLength = found?.content ? (found.textContent?.trim().length ?? 0) : 0;
  const dataBody = data?.body ?? "";

  const fromData =
    dataBody.length >= MIN_CHARS && dataBody.length > foundLength * 1.2
      ? {
          ...found,
          title: data?.headline ?? found?.title,
          byline: found?.byline ?? data?.author,
          content: bodyParagraphs(dataBody)
            .map((p) => `<p>${p.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>`)
            .join(""),
        }
      : undefined;
  const article = fromData ?? (foundLength >= MIN_CHARS ? found : pageText(parse(), meta));
  if (!article) throw new ImportError("unreadable");

  const host = new URL(url).hostname.replace(/^www\./, "");
  const site = article.siteName?.trim() || meta("og:site_name") || host;

  const named = meta("og:title") || article.title?.trim() || host;
  const title = (h1.length >= 3 && named.startsWith(h1) ? h1 : named).replace(
    new RegExp(`\\s+[|\\-–—·:]\\s+${site.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    "",
  );
  const byline = article.byline?.trim().replace(/^(by|yazan)\s+/i, "");
  const date = formatDate(article.publishedTime ?? published ?? undefined);

  const body = new DOMParser().parseFromString(article.content ?? "", "text/html").body;

  const heading = body.ownerDocument.createElement("h1");
  heading.textContent = title;
  const line = body.ownerDocument.createElement("p");
  const em = body.ownerDocument.createElement("em");
  em.textContent = [site, byline, date, note].filter(Boolean).join(" · ");
  line.append(em);
  body.prepend(heading, line);

  const images = new Map<string, Blob>();
  const sources = [...body.querySelectorAll("img")].map((img) => {
    const src =
      img.getAttribute("src") ||
      img.getAttribute("data-src") ||
      (img.getAttribute("srcset") ?? "").trim().split(/\s/)[0] ||
      "";
    const absolute = absoluteUrl(src, url);
    img.setAttribute("src", absolute);
    return absolute;
  });
  const wanted = [...new Set(sources.filter(Boolean))].slice(0, MAX_IMAGES);
  for (let i = 0; i < wanted.length; i += 6) {
    await Promise.all(
      wanted.slice(i, i + 6).map(async (src) => {
        const blob = await fetchImage(src).catch(() => undefined);
        if (blob) images.set(src, blob);
      }),
    );
  }

  const converter = new HtmlConverter(new Set());
  const own = url.replace(/#.*$/, "");
  converter.convert(body, {
    key: "article",

    resolve: (href) => {
      if (href.startsWith("#")) return `article${href}`;
      return href.startsWith(`${own}#`) ? `article${href.slice(own.length)}` : undefined;
    },
    image: (src) => images.get(src),
  });
  const { blocks, ids } = converter;
  const { sections, locate } = buildSections(blocks, new Set());
  resolveRefs(blocks, ids, locate);

  const toc: TocEntry[] = [];
  for (const [s, section] of sections.entries()) {
    for (const [b, block] of section.blocks.entries()) {
      if (block.type !== "heading" || block.level < 2 || block.level > 3) continue;
      const title = block.runs
        .map((r) => r.text)
        .join("")
        .trim();
      if (title) toc.push({ title, locator: { section: s, block: b, offset: 0 }, depth: block.level - 2 });
    }
  }
  titleSections(sections, toc);

  return {
    title,
    author: byline || site,
    lang: article.lang?.slice(0, 2).toLowerCase() || lang,
    toc,
    sections,
    charCount: countChars(sections),
    source: url,
  };
}

interface Found {
  title?: string | null;
  content?: string | null;
  byline?: string | null;
  siteName?: string | null;
  lang?: string | null;
  publishedTime?: string | null;
}

function pageText(doc: Document, meta: (name: string) => string | undefined): Found | undefined {
  for (const element of doc.body.querySelectorAll(CHROME)) element.remove();
  const main = doc.querySelector("main, [role='main'], article");
  const root = main && (main.textContent ?? "").trim().length >= MIN_PAGE_CHARS ? main : doc.body;
  if ((root.textContent ?? "").replace(/\s+/g, " ").trim().length < MIN_PAGE_CHARS) return undefined;
  return { title: doc.title || meta("og:title"), content: root.innerHTML, siteName: meta("og:site_name") };
}

function absoluteUrl(src: string, base: string): string {
  try {
    return src ? new URL(src, base).href : "";
  } catch {
    return "";
  }
}

function formatDate(value: string | undefined): string | undefined {
  const time = value ? Date.parse(value) : Number.NaN;
  if (Number.isNaN(time)) return undefined;
  return new Intl.DateTimeFormat(uiLocale(), { day: "numeric", month: "long", year: "numeric" }).format(time);
}
