import { ImportError, type ImportedBook } from "../model";
import { base64Blob, blankDocument, bookFromHtml } from "./document";
import { decodeText } from "./txt";

const XLINK = "http://www.w3.org/1999/xlink";

export async function importFb2(bytes: Uint8Array, fileName: string): Promise<ImportedBook> {
  const text = decodeFb2(bytes);
  const xml = new DOMParser().parseFromString(text, "application/xml");
  const root = xml.documentElement;
  if (root?.localName !== "FictionBook" || xml.getElementsByTagName("parsererror").length > 0) {
    throw new ImportError("corrupt");
  }
  const first = (parent: Element | Document | null | undefined, name: string) =>
    parent ? (Array.from(parent.getElementsByTagName(name))[0] ?? null) : null;
  const children = (parent: Element, name?: string) =>
    Array.from(parent.children).filter((c) => name === undefined || c.localName === name);
  const textOf = (el: Element | null) => el?.textContent?.replace(/\s+/g, " ").trim() || undefined;

  const info = first(first(xml, "description"), "title-info");
  const author = info
    ? children(info, "author")
        .map(
          (a) =>
            ["first-name", "middle-name", "last-name"]
              .map((n) => textOf(first(a, n)))
              .filter(Boolean)
              .join(" ") || textOf(first(a, "nickname")),
        )
        .filter(Boolean)
        .join(", ")
    : undefined;
  const href = (el: Element | null) =>
    el?.getAttributeNS(XLINK, "href") ?? el?.getAttribute("l:href") ?? el?.getAttribute("href") ?? "";

  const images = new Map<string, Blob>();
  for (const binary of Array.from(xml.getElementsByTagName("binary"))) {
    const id = binary.getAttribute("id");
    const blob = id && base64Blob(binary.textContent ?? "", binary.getAttribute("content-type") ?? "image/jpeg");
    if (id && blob) images.set(`#${id}`, blob);
  }
  const coverRef = href(first(first(info, "coverpage"), "image"));

  const doc = blankDocument();
  const body = doc.body;
  const bodies = children(root, "body");
  for (const part of bodies) {
    const isNotes = part.getAttribute("name") === "notes" || part.getAttribute("name") === "comments";
    if (isNotes) {
      for (const note of Array.from(part.getElementsByTagName("section"))) {
        const aside = doc.createElement("aside");
        aside.setAttribute("epub:type", "footnote");
        if (note.getAttribute("id")) aside.id = note.getAttribute("id") ?? "";
        for (const child of children(note)) if (child.localName !== "title") convert(child, aside, 0);
        body.append(aside);
      }
      continue;
    }
    convert(part, body, 0);
  }

  function convert(el: Element, into: HTMLElement, depth: number) {
    const add = (tag: string) => {
      const node = doc.createElement(tag);
      into.append(node);
      return node;
    };
    const inlineInto = (node: HTMLElement) => {
      for (const child of Array.from(el.childNodes)) {
        if (child.nodeType === 3) node.append(child.nodeValue ?? "");
        else if (child.nodeType === 1) inlineEl(child as Element, node);
      }
    };
    switch (el.localName) {
      case "body":
      case "section":
        for (const child of children(el)) convert(child, into, el.localName === "section" ? depth + 1 : depth);
        return;
      case "title": {
        const heading = add(`h${Math.min(6, depth + 1)}`);
        heading.textContent = children(el, "p")
          .map((p) => textOf(p))
          .filter(Boolean)
          .join(" · ");
        return;
      }
      case "subtitle":
        return inlineInto(add("h6"));
      case "p":
        return inlineInto(add("p"));
      case "v":
        return inlineInto(add("p"));
      case "epigraph":
      case "cite":
      case "poem":
      case "stanza": {
        const quote = el.localName === "stanza" ? into : add("blockquote");
        for (const child of children(el)) convert(child, quote, depth);
        return;
      }
      case "text-author":
        return inlineInto(add("p"));
      case "image": {
        const img = add("img");
        img.setAttribute("src", href(el));
        return;
      }
      case "table": {
        const table = add("table");
        for (const row of children(el, "tr")) {
          const tr = doc.createElement("tr");
          for (const cell of children(row)) {
            const td = doc.createElement("td");
            td.textContent = cell.textContent;
            tr.append(td);
          }
          table.append(tr);
        }
        return;
      }
      default:
        return;
    }
  }

  function inlineEl(el: Element, into: HTMLElement) {
    const tags: Record<string, string> = {
      emphasis: "em",
      strong: "strong",
      sup: "sup",
      sub: "sub",
      code: "code",
      strikethrough: "span",
      style: "span",
    };
    if (el.localName === "a") {
      const a = doc.createElement("a");
      a.setAttribute("href", href(el));
      if (el.getAttribute("type") === "note") a.setAttribute("epub:type", "noteref");
      a.textContent = el.textContent;
      into.append(a);
      return;
    }
    if (el.localName === "image") return;
    const node = doc.createElement(tags[el.localName] ?? "span");
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 3) node.append(child.nodeValue ?? "");
      else if (child.nodeType === 1) inlineEl(child as Element, node);
    }
    into.append(node);
  }

  return bookFromHtml(doc, {
    title: textOf(first(info, "book-title")),
    author,
    lang: textOf(first(info, "lang")),
    cover: images.get(coverRef),
    fileName,
    images,
  });
}

function decodeFb2(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /encoding=["']([\w-]+)["']/i.exec(head)?.[1];
  if (encoding && !/^utf-?8$/i.test(encoding)) {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {}
  }
  return decodeText(bytes);
}
