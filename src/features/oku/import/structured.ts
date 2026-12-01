export interface ArticleData {
  body?: string;
  headline?: string;
  author?: string;

  isPaywalled: boolean;

  selectors: string[];
}

const ARTICLE = /Article|BlogPosting|Report|NewsArticle/;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isFalse = (v: unknown) => v === false || (typeof v === "string" && v.toLowerCase() === "false");

export function articleData(scripts: readonly string[]): ArticleData {
  const out: ArticleData = { isPaywalled: false, selectors: [] };
  const visit = (node: unknown, depth: number) => {
    if (depth > 6) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (!isRecord(node)) return;
    if (Array.isArray(node["@graph"])) visit(node["@graph"], depth + 1);
    const types = ([] as unknown[]).concat(node["@type"] ?? []).filter((t): t is string => typeof t === "string");
    if (!types.some((t) => ARTICLE.test(t))) return;
    if (isFalse(node.isAccessibleForFree)) out.isPaywalled = true;
    for (const part of ([] as unknown[]).concat(node.hasPart ?? [])) {
      if (isRecord(part) && typeof part.cssSelector === "string" && isFalse(part.isAccessibleForFree)) {
        out.selectors.push(part.cssSelector);
      }
    }
    const body = typeof node.articleBody === "string" ? node.articleBody.trim() : "";
    if (body.length > (out.body?.length ?? 0)) out.body = body;
    if (!out.headline && typeof node.headline === "string") out.headline = node.headline.trim();
    const author = ([] as unknown[]).concat(node.author ?? [])[0];
    const name = typeof author === "string" ? author : isRecord(author) ? author.name : undefined;
    if (!out.author && typeof name === "string") out.author = name.trim();
  };
  for (const script of scripts) {
    try {
      visit(JSON.parse(script), 0);
    } catch {}
  }
  return out;
}

export function bodyParagraphs(body: string): string[] {
  const text = body.replace(/\r\n?/g, "\n");
  const split = /\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split("\n");
  return split.map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
}
