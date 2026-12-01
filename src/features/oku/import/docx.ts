import { ImportError, type ImportedBook } from "../model";
import { blankDocument, bookFromHtml } from "./document";
import { ZipReader } from "./zip";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

export async function importDocx(bytes: Uint8Array<ArrayBuffer>, fileName: string): Promise<ImportedBook> {
  const zip = new ZipReader(bytes);
  if (!zip.has("word/document.xml")) throw new ImportError("corrupt");
  const parse = async (name: string) =>
    zip.has(name) ? new DOMParser().parseFromString(await zip.text(name), "application/xml") : null;
  const [main, styles, rels, core, numbering, notes] = await Promise.all([
    parse("word/document.xml"),
    parse("word/styles.xml"),
    parse("word/_rels/document.xml.rels"),
    parse("docProps/core.xml"),
    parse("word/numbering.xml"),
    parse("word/footnotes.xml"),
  ]);
  if (!main || main.getElementsByTagName("parsererror").length > 0) throw new ImportError("corrupt");

  const all = (parent: Element | Document | null, name: string) =>
    parent ? Array.from(parent.getElementsByTagNameNS(W, name)) : [];
  const child = (parent: Element | null, name: string) =>
    parent ? (Array.from(parent.children).find((c) => c.namespaceURI === W && c.localName === name) ?? null) : null;
  const val = (el: Element | null) => el?.getAttributeNS(W, "val") ?? el?.getAttribute("w:val") ?? null;

  const styleById = new Map(all(styles, "style").map((s) => [s.getAttributeNS(W, "styleId") ?? "", s]));
  const levelOf = (id: string | null, seen = 0): number | undefined => {
    const style = id ? styleById.get(id) : undefined;
    if (!style || seen > 5) return undefined;
    const name = (val(child(style, "name")) ?? "").toLowerCase();
    if (name === "title") return 0;
    const heading = /^heading (\d)$/.exec(name)?.[1];
    if (heading) return Number(heading);
    const outline = val(child(child(style, "pPr"), "outlineLvl"));
    if (outline !== null && Number(outline) < 6) return Number(outline) + 1;
    return levelOf(val(child(style, "basedOn")), seen + 1);
  };

  const ordered = new Set<string>();
  const abstractOf = new Map(
    all(numbering, "num").map((n) => [n.getAttributeNS(W, "numId") ?? "", val(child(n, "abstractNumId")) ?? ""]),
  );
  for (const abstract of all(numbering, "abstractNum")) {
    const format = val(child(child(abstract, "lvl"), "numFmt"));
    if (format && format !== "bullet") ordered.add(abstract.getAttributeNS(W, "abstractNumId") ?? "");
  }

  const targets = new Map(
    rels
      ? Array.from(rels.getElementsByTagName("Relationship")).map((r) => [
          r.getAttribute("Id") ?? "",
          r.getAttribute("Target") ?? "",
        ])
      : [],
  );
  const images = new Map<string, Blob>();
  const imageFor = async (id: string) => {
    const target = targets.get(id);
    if (!target) return undefined;
    const path = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
    if (!zip.has(path)) return undefined;
    const type = /\.png$/i.test(path) ? "image/png" : /\.gif$/i.test(path) ? "image/gif" : "image/jpeg";
    if (!images.has(path)) images.set(path, new Blob([await zip.read(path)], { type }));
    return path;
  };

  const doc = blankDocument();
  const textOf = (el: Element | null) =>
    el
      ? Array.from(el.getElementsByTagName("*"))
          .find((e) => e.localName === "title")
          ?.textContent?.trim()
      : undefined;
  doc.title = textOf(core?.documentElement ?? null) ?? "";

  const paragraph = async (p: Element) => {
    const props = child(p, "pPr");
    const level = levelOf(val(child(props, "pStyle")));
    const outline = val(child(props, "outlineLvl"));
    const numbered = child(props, "numPr");
    let node: HTMLElement;
    if (level !== undefined || (outline !== null && Number(outline) < 6)) {
      const n = level ?? Number(outline) + 1;

      node = doc.createElement(`h${Math.min(6, n + 1)}`);
    } else if (numbered) {
      const numId = val(child(numbered, "numId")) ?? "";
      const isOrdered = ordered.has(abstractOf.get(numId) ?? "");
      node = doc.createElement("li");
      node.dataset.list = isOrdered ? "ol" : "ul";
      node.dataset.depth = val(child(numbered, "ilvl")) ?? "0";
    } else {
      node = doc.createElement("p");
    }
    for (const part of Array.from(p.children)) {
      if (part.localName === "r") await run(part, node);
      else if (part.localName === "hyperlink") {
        const href = targets.get(part.getAttributeNS(R, "id") ?? part.getAttribute("r:id") ?? "");
        const anchor = part.getAttributeNS(W, "anchor");
        const a = doc.createElement("a");
        if (href || anchor) a.setAttribute("href", href ?? `#${anchor}`);
        for (const r of Array.from(part.children)) if (r.localName === "r") await run(r, a);
        node.append(a);
      } else if (part.localName === "bookmarkStart") {
        const name = part.getAttributeNS(W, "name");
        if (name && !node.id) node.id = name;
      }
    }
    return node;
  };

  const run = async (r: Element, into: HTMLElement) => {
    const props = child(r, "rPr");
    const on = (name: string) => {
      const el = child(props, name);
      return el !== null && val(el) !== "0" && val(el) !== "false";
    };
    const align = val(child(props, "vertAlign"));
    let target: HTMLElement = into;
    const wrap = (tag: string) => {
      const node = doc.createElement(tag);
      target.append(node);
      target = node;
    };
    if (on("b")) wrap("strong");
    if (on("i")) wrap("em");
    if (align === "superscript") wrap("sup");
    else if (align === "subscript") wrap("sub");
    for (const part of Array.from(r.children)) {
      if (part.localName === "t") target.append(part.textContent ?? "");
      else if (part.localName === "tab") target.append(" ");
      else if (part.localName === "br" || part.localName === "cr") target.append(doc.createElement("br"));
      else if (part.localName === "footnoteReference") {
        const id = part.getAttributeNS(W, "id") ?? "";
        const a = doc.createElement("a");
        a.setAttribute("href", `#footnote-${id}`);
        a.setAttribute("epub:type", "noteref");
        a.textContent = id;
        const sup = doc.createElement("sup");
        sup.append(a);
        target.append(sup);
      } else if (part.localName === "drawing" || part.localName === "pict") {
        const blip = Array.from(part.getElementsByTagName("*")).find(
          (e) => e.localName === "blip" || e.localName === "imagedata",
        );
        const id = blip?.getAttributeNS(R, "embed") ?? blip?.getAttributeNS(R, "id") ?? blip?.getAttribute("r:embed");
        const path = id ? await imageFor(id) : undefined;
        if (path) {
          const img = doc.createElement("img");
          img.setAttribute("src", path);
          target.append(img);
        }
      }
    }
  };

  const table = (tbl: Element) => {
    const node = doc.createElement("table");
    for (const tr of Array.from(tbl.children).filter((c) => c.localName === "tr")) {
      const row = doc.createElement("tr");
      for (const tc of Array.from(tr.children).filter((c) => c.localName === "tc")) {
        const cell = doc.createElement("td");
        cell.textContent = all(tc, "t")
          .map((t) => t.textContent)
          .join("");
        row.append(cell);
      }
      node.append(row);
    }
    return node;
  };

  const body = child(main.documentElement, "body");
  if (!body) throw new ImportError("empty");
  let list: { node: HTMLElement; tag: string } | null = null;
  for (const part of Array.from(body.children)) {
    if (part.localName === "tbl") {
      list = null;
      doc.body.append(table(part));
      continue;
    }
    if (part.localName !== "p") continue;
    const node = await paragraph(part);
    if (node.localName === "li") {
      const tag = node.dataset.list ?? "ul";
      if (!list || list.tag !== tag) {
        list = { node: doc.createElement(tag), tag };
        doc.body.append(list.node);
      }
      list.node.append(node);
    } else {
      list = null;
      if ((node.textContent ?? "").trim() || node.querySelector("img")) doc.body.append(node);
    }
  }

  for (const note of all(notes, "footnote")) {
    const id = note.getAttributeNS(W, "id") ?? "";
    if (Number(id) <= 0) continue;
    const aside = doc.createElement("aside");
    aside.setAttribute("epub:type", "footnote");
    aside.id = `footnote-${id}`;
    for (const p of all(note, "p")) aside.append(await paragraph(p));
    doc.body.append(aside);
  }

  const creator = core
    ? Array.from(core.getElementsByTagName("*"))
        .find((e) => e.localName === "creator")
        ?.textContent?.trim()
    : undefined;
  return bookFromHtml(doc, { title: doc.title, author: creator, fileName, images });
}
