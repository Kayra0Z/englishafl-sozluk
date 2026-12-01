const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function inline(text: string): string {
  const codes: string[] = [];
  let out = escapeHtml(text).replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(code);
    return `${MARK}${codes.length - 1}${MARK}`;
  });
  out = out
    .replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, '<a href="$2">$1</a>')
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "<strong>$2</strong>")
    .replace(/(^|[^\w*])\*(?=\S)([^*]*?\S)\*(?!\w)/g, "$1<em>$2</em>")
    .replace(/(^|[^\w_])_(?=\S)([^_]*?\S)_(?!\w)/g, "$1<em>$2</em>")
    .replace(/ {2,}\n|\\\n/g, "<br>");
  return out.replace(CODE_MARK, (_, i: string) => `<code>${codes[Number(i)] ?? ""}</code>`);
}

const MARK = String.fromCharCode(0xe000);
const CODE_MARK = new RegExp(String.raw`${MARK}(\d+)${MARK}`, "g");

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const FENCE = /^\s*(```|~~~)/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ATX = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;

export function markdownToHtml(source: string): string {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let paragraph: string[] = [];

  const lists: { tag: "ul" | "ol"; indent: number }[] = [];

  const flush = () => {
    if (paragraph.length) out.push(`<p>${inline(paragraph.join("\n"))}</p>`);
    paragraph = [];
  };
  const closeLists = (indent = -1) => {
    while (lists.length && (lists.at(-1)?.indent ?? 0) > indent) out.push(`</li></${lists.pop()?.tag}>`);
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (FENCE.test(line)) {
      flush();
      closeLists();
      const fence = FENCE.exec(line)?.[1] ?? "```";
      const code: string[] = [];
      while (++i < lines.length && !(lines[i] ?? "").trim().startsWith(fence)) code.push(lines[i] ?? "");
      out.push(`<pre>${escapeHtml(code.join("\n"))}</pre>`);
      continue;
    }
    if (!line.trim()) {
      flush();

      const next = lines[i + 1] ?? "";
      if (lists.length && !LIST.test(next) && !/^\s{2,}\S/.test(next)) closeLists();
      continue;
    }
    const atx = ATX.exec(line);
    if (atx) {
      flush();
      closeLists();
      const level = atx[1]?.length ?? 1;
      out.push(`<h${level}>${inline(atx[2] ?? "")}</h${level}>`);
      continue;
    }
    const underline = lines[i + 1] ?? "";
    if (paragraph.length === 0 && !lists.length && /^\s*(=+|-+)\s*$/.test(underline) && !LIST.test(line)) {
      const level = underline.trim().startsWith("=") ? 1 : 2;
      out.push(`<h${level}>${inline(line.trim())}</h${level}>`);
      i++;
      continue;
    }
    if (RULE.test(line)) {
      flush();
      closeLists();
      out.push("<hr>");
      continue;
    }
    if (/^\s{0,3}>/.test(line)) {
      flush();
      closeLists();
      const quote: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i] ?? ""))
        quote.push((lines[i++] ?? "").replace(/^\s{0,3}>\s?/, ""));
      i--;
      out.push(`<blockquote>${markdownToHtml(quote.join("\n"))}</blockquote>`);
      continue;
    }
    const item = LIST.exec(line);
    if (item) {
      flush();
      const indent = item[1]?.length ?? 0;
      const tag = /\d/.test(item[2] ?? "") ? "ol" : "ul";
      const open = lists.at(-1);
      if (!open || indent > open.indent) {
        lists.push({ tag, indent });
        out.push(`<${tag}><li>`);
      } else {
        closeLists(indent);
        out.push("</li><li>");
      }
      out.push(inline(item[3] ?? ""));
      continue;
    }
    if (lists.length && /^\s+\S/.test(line)) {
      out.push(` ${inline(line.trim())}`);
      continue;
    }
    closeLists();
    paragraph.push(line.trim());
  }
  flush();
  closeLists();
  return out.join("\n");
}
