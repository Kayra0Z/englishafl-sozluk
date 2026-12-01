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
import { HtmlConverter, resolveRefs } from "./html";
import { ZipReader } from "./zip";

const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);

interface ManifestItem {
  path: string;
  type: string;
  properties: string[];
}

export async function importEpub(
  bytes: Uint8Array<ArrayBuffer>,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportedBook> {
  const zip = new ZipReader(bytes);
  if (!zip.has("META-INF/container.xml")) throw new ImportError("not-epub");
  await refuseDrm(zip);

  const container = parseXml(await zip.text("META-INF/container.xml"));
  const opfPath = byTag(container, "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath || !zip.has(opfPath)) throw new ImportError("corrupt", "no package document");
  const opf = parseXml(await zip.text(opfPath));

  const metas = byTag(opf, "meta");
  const layout = metas.find((m) => m.getAttribute("property") === "rendition:layout")?.textContent?.trim();
  if (layout === "pre-paginated") throw new ImportError("fixed-layout");

  const manifest = new Map<string, ManifestItem>();
  for (const item of byTag(opf, "item")) {
    const id = item.getAttribute("id");
    const href = item.getAttribute("href");
    if (!id || !href) continue;
    manifest.set(id, {
      path: resolvePath(opfPath, href).path,
      type: item.getAttribute("media-type") ?? "",
      properties: (item.getAttribute("properties") ?? "").split(/\s+/),
    });
  }
  const typeOf = new Map([...manifest.values()].map((item) => [item.path, item.type]));

  const itemrefs = byTag(opf, "itemref");
  const ordered = [
    ...itemrefs.filter((r) => r.getAttribute("linear") !== "no"),
    ...itemrefs.filter((r) => r.getAttribute("linear") === "no"),
  ];
  const spine = ordered
    .map((ref) => manifest.get(ref.getAttribute("idref") ?? ""))
    .filter((item): item is ManifestItem => Boolean(item && /html/.test(item.type) && zip.has(item.path)));
  if (spine.length === 0) throw new ImportError("empty");

  const coverId =
    [...manifest.entries()].find(([, item]) => item.properties.includes("cover-image"))?.[0] ??
    metas.find((m) => m.getAttribute("name") === "cover")?.getAttribute("content");
  const coverPath = coverId ? manifest.get(coverId)?.path : undefined;
  const cover = coverPath && zip.has(coverPath) ? await readBlob(zip, coverPath, typeOf) : undefined;

  const rawToc = await readToc(zip, opf, manifest);
  const converter = new HtmlConverter(new Set(rawToc.map((entry) => entry.key)));
  const images = new Map<string, Blob>();

  for (const [i, item] of spine.entries()) {
    const doc = parseXhtml(await zip.text(item.path));
    const body = byTag(doc, "body")[0];
    if (body) {
      for (const el of [...byTag(body, "img"), ...byTag(body, "image")]) {
        const src = el.getAttribute("src") ?? el.getAttribute("href") ?? el.getAttribute("xlink:href");
        const path = src ? resolvePath(item.path, src).path : "";
        if (path && path !== coverPath && !images.has(path) && zip.has(path)) {
          images.set(path, await readBlob(zip, path, typeOf));
        }
      }
      converter.convert(body, {
        key: item.path,
        resolve: (href) => (/^[a-z][a-z\d+.-]*:/i.test(href) ? undefined : resolvePath(item.path, href).key),
        image: (src) => images.get(resolvePath(item.path, src).path),
      });
    }
    onProgress?.(i + 1, spine.length);
    await yieldToMain();
  }

  const { blocks, ids, breaks } = converter;
  if (!blocks.some((b) => b.type !== "image")) throw new ImportError("empty");
  const { sections, locate } = buildSections(blocks, breaks);

  resolveRefs(blocks, ids, locate);

  const toc: TocEntry[] = [];
  for (const entry of rawToc) {
    const index = ids.get(entry.key);
    if (index !== undefined) toc.push({ title: entry.title, locator: locate(index), depth: entry.depth });
  }
  titleSections(sections, toc);

  const title = byTag(opf, "title")[0]?.textContent?.trim();
  const authors = byTag(opf, "creator")
    .map((c) => c.textContent?.trim())
    .filter(Boolean);
  return {
    title: title || tOf(SHELF).untitledBook,
    author: authors.length ? authors.join(", ") : undefined,
    lang: byTag(opf, "language")[0]?.textContent?.trim() || undefined,
    cover,
    toc,
    sections,
    charCount: countChars(sections),
  };
}

async function refuseDrm(zip: ZipReader) {
  if (zip.has("META-INF/rights.xml")) throw new ImportError("drm");
  if (!zip.has("META-INF/encryption.xml")) return;
  const encryption = parseXml(await zip.text("META-INF/encryption.xml"));
  for (const method of byTag(encryption, "EncryptionMethod")) {
    if (!FONT_OBFUSCATION.has(method.getAttribute("Algorithm") ?? "")) throw new ImportError("drm");
  }
}

interface RawTocEntry {
  title: string;
  key: string;
  depth: number;
}

async function readToc(zip: ZipReader, opf: Document, manifest: Map<string, ManifestItem>): Promise<RawTocEntry[]> {
  const entries: RawTocEntry[] = [];
  const nav = [...manifest.values()].find((item) => item.properties.includes("nav"));
  if (nav && zip.has(nav.path)) {
    const doc = parseXhtml(await zip.text(nav.path));
    const navs = byTag(doc, "nav");
    const toc =
      navs.find((n) => /\btoc\b/.test(n.getAttribute("epub:type") ?? n.getAttribute("role") ?? "")) ?? navs[0];
    const walk = (list: Element, depth: number) => {
      for (const li of Array.from(list.children).filter((c) => c.localName === "li")) {
        const a = Array.from(li.children).find((c) => c.localName === "a");
        const href = a?.getAttribute("href");
        const title = clean(a?.textContent);
        if (href && title) entries.push({ title, key: resolvePath(nav.path, href).key, depth });
        const nested = Array.from(li.children).find((c) => c.localName === "ol" || c.localName === "ul");
        if (nested) walk(nested, depth + 1);
      }
    };
    const list = toc && Array.from(toc.children).find((c) => c.localName === "ol" || c.localName === "ul");
    if (list) walk(list, 0);
    if (entries.length) return entries;
  }

  const ncxId = byTag(opf, "spine")[0]?.getAttribute("toc");
  const ncx =
    (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((i) => i.type === "application/x-dtbncx+xml");
  if (!ncx || !zip.has(ncx.path)) return entries;
  const doc = parseXml(await zip.text(ncx.path));
  const walk = (parent: Element, depth: number) => {
    for (const point of Array.from(parent.children).filter((c) => c.localName === "navPoint")) {
      const title = clean(byTag(point, "text")[0]?.textContent);
      const src = byTag(point, "content")[0]?.getAttribute("src");
      if (title && src) entries.push({ title, key: resolvePath(ncx.path, src).key, depth });
      walk(point, depth + 1);
    }
  };
  const navMap = byTag(doc, "navMap")[0];
  if (navMap) walk(navMap, 0);
  return entries;
}

async function readBlob(zip: ZipReader, path: string, typeOf: Map<string, string>): Promise<Blob> {
  const bytes = await zip.read(path);
  return new Blob([bytes], { type: typeOf.get(path) ?? "" });
}

function resolvePath(base: string, href: string): { path: string; key: string } {
  const url = new URL(href, `https://epub.invalid/${base}`);
  const path = decodeURIComponent(url.pathname.slice(1));
  const fragment = decodeURIComponent(url.hash.slice(1));
  return { path, key: fragment ? `${path}#${fragment}` : path };
}

function byTag(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function clean(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (byTag(doc, "parsererror").length) throw new ImportError("corrupt", "invalid XML");
  return doc;
}

function parseXhtml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, "application/xhtml+xml");
  if (!byTag(doc, "parsererror").length) return doc;
  return new DOMParser().parseFromString(text, "text/html");
}
