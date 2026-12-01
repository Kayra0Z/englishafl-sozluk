export type WikiSource = "simplewiki" | "wikipedia" | "wikinews" | "wikivoyage";
export type DiscoverSource = "gutenberg" | WikiSource | "plos";

export interface Discovery {
  id: string;
  source: DiscoverSource;
  title: string;

  by?: string;

  summary?: string;

  url: string;
}

export const SOURCES: Record<DiscoverSource, { credit: string; license: string }> = {
  gutenberg: { credit: "Project Gutenberg", license: "" },
  simplewiki: { credit: "Simple English Wikipedia", license: "CC BY-SA" },
  wikipedia: { credit: "Wikipedia", license: "CC BY-SA" },
  wikinews: { credit: "Wikinews", license: "CC BY" },
  wikivoyage: { credit: "Wikivoyage", license: "CC BY-SA" },
  plos: { credit: "PLOS", license: "CC BY" },
};

const WIKI_HOSTS: Record<WikiSource, string> = {
  simplewiki: "simple.wikipedia.org",
  wikipedia: "en.wikipedia.org",
  wikinews: "en.wikinews.org",
  wikivoyage: "en.wikivoyage.org",
};

export function gutenbergFeed(query: string): string {
  const q = query.trim();

  return `https://www.gutenberg.org/ebooks/search.opds/?sort_order=downloads&query=${encodeURIComponent(`l.en ${q}`.trim())}`;
}

export function wikiSearch(source: WikiSource, query: string, limit = 8): string {
  const params = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: query.trim(),
    gsrlimit: String(limit),
    gsrnamespace: "0",
    prop: "extracts",
    exintro: "1",
    explaintext: "1",
    exchars: "180",
    exlimit: String(limit),
    format: "json",
    origin: "*",
  });
  return `https://${WIKI_HOSTS[source]}/w/api.php?${params}`;
}

export function plosSearch(query: string, limit = 8): string {
  const phrase = query
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const params = new URLSearchParams({
    q: `title:"${phrase}" OR abstract:"${phrase}"`,
    fq: "doc_type:full",
    fl: "id,title_display,author_display,journal,abstract",
    rows: String(limit),
    wt: "json",
  });
  return `https://api.plos.org/search?${params}`;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const unescapeXml = (text: string) =>
  text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code.startsWith("#x") || code.startsWith("#X")) return String.fromCodePoint(Number.parseInt(code.slice(2), 16));
    if (code.startsWith("#")) return String.fromCodePoint(Number(code.slice(1)));
    return ENTITIES[code.toLowerCase()] ?? whole;
  });

const tag = (entry: string, name: string) => {
  const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(entry);
  return match?.[1] === undefined ? undefined : unescapeXml(match[1]).replace(/\s+/g, " ").trim();
};

export function parseGutenbergFeed(xml: string): Discovery[] {
  const out: Discovery[] = [];
  for (const entry of xml.split("<entry>").slice(1)) {
    const id = /<id>https?:\/\/www\.gutenberg\.org\/ebooks\/(\d+)\.opds<\/id>/.exec(entry)?.[1];
    const title = tag(entry, "title");
    if (!id || !title) continue;
    const by = tag(entry, "content");
    out.push({
      id: `gutenberg-${id}`,
      source: "gutenberg",
      title,
      ...(by && { by }),

      url: `https://www.gutenberg.org/ebooks/${id}.epub.noimages`,
    });
  }
  return out;
}

export function gutenbergCover(source: string | undefined): string | null {
  const id = source && /^https?:\/\/(?:www\.)?gutenberg\.org\/(?:ebooks|cache\/epub)\/(\d+)/.exec(source)?.[1];
  return id ? `https://www.gutenberg.org/cache/epub/${id}/pg${id}.cover.medium.jpg` : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function parseWikiSearch(json: unknown, source: WikiSource): Discovery[] {
  const pages = isRecord(json) && isRecord(json.query) && isRecord(json.query.pages) ? json.query.pages : {};
  return Object.values(pages)
    .flatMap((page) => {
      if (!isRecord(page) || typeof page.title !== "string" || typeof page.pageid !== "number") return [];
      const extract = typeof page.extract === "string" ? page.extract.replace(/\s+/g, " ").trim() : "";

      const summary = extract.replace(/^[A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}, \d{4}\s*/, "");
      if (/\bmay (also )?refer to\b/.test(summary) || /\(disambiguation\)$/.test(page.title)) return [];
      return [
        {
          index: typeof page.index === "number" ? page.index : 0,
          item: {
            id: `${source}-${page.pageid}`,
            source,
            title: page.title,
            ...(summary && { summary }),
            url: `https://${WIKI_HOSTS[source]}/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`,
          } satisfies Discovery,
        },
      ];
    })
    .sort((a, b) => a.index - b.index)
    .map(({ item }) => item);
}

const plain = (html: string) =>
  unescapeXml(html.replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .trim();

export function parsePlosSearch(json: unknown): Discovery[] {
  const docs = isRecord(json) && isRecord(json.response) && Array.isArray(json.response.docs) ? json.response.docs : [];
  return docs.flatMap((doc: unknown) => {
    if (!isRecord(doc) || typeof doc.id !== "string" || typeof doc.title_display !== "string") return [];
    if (!/^10\.1371\/[\w.]+$/.test(doc.id)) return [];
    const authors = Array.isArray(doc.author_display) ? doc.author_display.filter((a) => typeof a === "string") : [];
    const author = authors.length > 1 ? `${authors[0]} et al.` : authors[0];
    const journal = typeof doc.journal === "string" ? doc.journal : undefined;
    const by = [author, journal].filter(Boolean).join(" · ");
    const abstract = Array.isArray(doc.abstract) && typeof doc.abstract[0] === "string" ? plain(doc.abstract[0]) : "";
    const summary = abstract.length > 180 ? `${abstract.slice(0, 180).replace(/\s+\S*$/, "")}…` : abstract;
    return [
      {
        id: `plos-${doc.id}`,
        source: "plos",
        title: plain(doc.title_display),
        ...(by && { by }),
        ...(summary && { summary }),

        url: `https://doi.org/${doc.id}`,
      } satisfies Discovery,
    ];
  });
}

const sameAddress = (a: string, b: string) => {
  try {
    return decodeURI(a).replace(/^http:/, "https:") === decodeURI(b).replace(/^http:/, "https:");
  } catch {
    return a === b;
  }
};

export function isSourceOf(item: Discovery, source: string | undefined): boolean {
  if (!source) return false;
  const key = item.id.slice(item.source.length + 1);
  if (item.source === "gutenberg") {
    return /gutenberg\.org\/(?:ebooks|cache\/epub|files)\/(\d+)/.exec(source)?.[1] === key;
  }
  if (item.source === "plos") return source.includes(key);
  return sameAddress(item.url, source);
}

export const TOPICS = ["Space", "Volcano", "History of Turkey", "Human brain", "Climate", "Football", "Music", "Ocean"];

const CLASSIC_ROWS: readonly [id: number, book: string, author: string, level: "A2" | "B1" | "B2" | "C1"][] = [
  [11, "Alice's Adventures in Wonderland", "Lewis Carroll", "B1"],
  [43, "The Strange Case of Dr. Jekyll and Mr. Hyde", "Robert Louis Stevenson", "B1"],
  [1661, "The Adventures of Sherlock Holmes", "Arthur Conan Doyle", "B2"],
  [174, "The Picture of Dorian Gray", "Oscar Wilde", "B2"],
  [64317, "The Great Gatsby", "F. Scott Fitzgerald", "B2"],
  [84, "Frankenstein", "Mary Wollstonecraft Shelley", "C1"],
  [1342, "Pride and Prejudice", "Jane Austen", "C1"],
];

export const CURATED_CLASSICS: readonly (Discovery & { level: "A2" | "B1" | "B2" | "C1" })[] = CLASSIC_ROWS.map(
  ([id, book, by, level]) => ({
    id: `gutenberg-${id}`,
    source: "gutenberg",
    title: book,
    by,
    level,
    url: `https://www.gutenberg.org/ebooks/${id}.epub.noimages`,
  }),
);
