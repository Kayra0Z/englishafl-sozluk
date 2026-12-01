import { describe, expect, it } from "vitest";
import {
  type Discovery,
  gutenbergCover,
  gutenbergFeed,
  isSourceOf,
  parseGutenbergFeed,
  parsePlosSearch,
  parseWikiSearch,
  plosSearch,
  wikiSearch,
} from "./discover";

const FEED = `<feed><title>x</title>
<entry>
<id>https://www.gutenberg.org/ebooks/subjects/search.opds/?query=sherlock</id>
<title>Subjects</title>
<content type="text">3 subject headings match your search.</content>
</entry>
<entry>
<updated>2026-11-10T14:31:09Z</updated>
<id>https://www.gutenberg.org/ebooks/2349.opds</id>
<title>The Adventure of the Devil&apos;s Foot</title>
<content type="text">Arthur Conan Doyle</content>
<link type="image/png" rel="http://opds-spec.org/image/thumbnail" href="data:image/png;base64,AAAA"/>
</entry>
<entry>
<id>https://www.gutenberg.org/ebooks/1661.opds</id>
<title>Tom &amp; Jerry &#233;</title>
</entry></feed>`;

describe("parseGutenbergFeed", () => {
  it("takes the books with their authors and skips the headings", () => {
    expect(parseGutenbergFeed(FEED)).toEqual([
      {
        id: "gutenberg-2349",
        source: "gutenberg",
        title: "The Adventure of the Devil's Foot",
        by: "Arthur Conan Doyle",
        url: "https://www.gutenberg.org/ebooks/2349.epub.noimages",
      },
      {
        id: "gutenberg-1661",
        source: "gutenberg",
        title: "Tom & Jerry é",
        url: "https://www.gutenberg.org/ebooks/1661.epub.noimages",
      },
    ]);
  });

  it("gives nothing for something that isn't a feed", () => {
    expect(parseGutenbergFeed("<html>503</html>")).toEqual([]);
  });
});

describe("parseWikiSearch", () => {
  const answer = {
    query: {
      pages: {
        "2": { pageid: 2, title: "Dormant volcano", index: 2, extract: "Dormant  volcanoes are quiet." },
        "1": { pageid: 1, title: "Volcano", index: 1, extract: "A volcano is a mountain." },
        "3": { pageid: 3, title: "Vulcan", index: 3, extract: "Vulcan may refer to:" },
        "4": { title: "No id" },
      },
    },
  };

  it("orders pages as the search ranked them and drops disambiguation pages", () => {
    expect(parseWikiSearch(answer, "simplewiki")).toEqual([
      {
        id: "simplewiki-1",
        source: "simplewiki",
        title: "Volcano",
        summary: "A volcano is a mountain.",
        url: "https://simple.wikipedia.org/wiki/Volcano",
      },
      {
        id: "simplewiki-2",
        source: "simplewiki",
        title: "Dormant volcano",
        summary: "Dormant volcanoes are quiet.",
        url: "https://simple.wikipedia.org/wiki/Dormant_volcano",
      },
    ]);
  });

  it("survives an answer without results", () => {
    expect(parseWikiSearch({ batchcomplete: "" }, "wikipedia")).toEqual([]);
    expect(parseWikiSearch(null, "wikipedia")).toEqual([]);
  });
});

describe("addresses", () => {
  it("asks Gutenberg for English books", () => {
    expect(gutenbergFeed(" sherlock holmes ")).toContain("query=l.en%20sherlock%20holmes");
    expect(gutenbergFeed("")).toContain("query=l.en");
  });

  it("asks a wiki for pages with their opening words", () => {
    const url = new URL(wikiSearch("wikipedia", "black hole"));
    expect(url.hostname).toBe("en.wikipedia.org");
    expect(url.searchParams.get("gsrsearch")).toBe("black hole");
    expect(url.searchParams.get("origin")).toBe("*");
  });
});

describe("wikinews", () => {
  it("drops the date a story opens with", () => {
    const json = {
      query: {
        pages: { 1: { pageid: 1, title: "Conference opens", extract: "Tuesday, December 8, 2009 The UN met." } },
      },
    };
    expect(parseWikiSearch(json, "wikinews")[0]).toMatchObject({
      summary: "The UN met.",
      url: "https://en.wikinews.org/wiki/Conference_opens",
    });
  });
});

describe("plos", () => {
  it("searches a plain phrase, without the query's own syntax", () => {
    const q = new URL(plosSearch(' brain: "sleep" ')).searchParams.get("q");
    expect(q).toBe('title:"brain sleep" OR abstract:"brain sleep"');
  });

  it("reads title, authors, journal and the abstract's opening; skips what isn't an article", () => {
    const json = {
      response: {
        docs: [
          {
            id: "10.1371/journal.pone.0159909",
            journal: "PLOS ONE",
            author_display: ["Toni Lyn Morelli", "Christopher Daly"],
            abstract: ["\n  Refugia have <i>long</i> been studied. "],
            title_display: "Managing <i>Climate</i> Change Refugia",
          },
          { id: "10.1371/journal.pone.1", title_display: "Alone", author_display: ["A B"], abstract: [""] },
          { id: "javascript:alert(1)", title_display: "Bad" },
        ],
      },
    };
    expect(parsePlosSearch(json)).toEqual([
      {
        id: "plos-10.1371/journal.pone.0159909",
        source: "plos",
        title: "Managing Climate Change Refugia",
        by: "Toni Lyn Morelli et al. · PLOS ONE",
        summary: "Refugia have long been studied.",
        url: "https://doi.org/10.1371/journal.pone.0159909",
      },
      {
        id: "plos-10.1371/journal.pone.1",
        source: "plos",
        title: "Alone",
        by: "A B",
        url: "https://doi.org/10.1371/journal.pone.1",
      },
    ]);
    expect(parsePlosSearch(null)).toEqual([]);
  });
});

describe("isSourceOf", () => {
  const book: Discovery = {
    id: "gutenberg-84",
    source: "gutenberg",
    title: "F",
    url: "https://www.gutenberg.org/ebooks/84.epub.noimages",
  };
  const page: Discovery = {
    id: "simplewiki-9",
    source: "simplewiki",
    title: "Human brain",
    url: "https://simple.wikipedia.org/wiki/Human_brain",
  };
  const paper: Discovery = {
    id: "plos-10.1371/journal.pone.1",
    source: "plos",
    title: "P",
    url: "https://doi.org/10.1371/journal.pone.1",
  };

  it("knows a book by its number, wherever the catalog redirected", () => {
    expect(isSourceOf(book, "https://www.gutenberg.org/cache/epub/84/pg84.epub")).toBe(true);
    expect(isSourceOf(book, book.url)).toBe(true);
    expect(isSourceOf(book, "https://www.gutenberg.org/ebooks/844.epub.noimages")).toBe(false);
    expect(isSourceOf(book, undefined)).toBe(false);
  });

  it("knows a wiki page by its address and a paper by its DOI", () => {
    expect(isSourceOf(page, "https://simple.wikipedia.org/wiki/Human_brain")).toBe(true);
    expect(isSourceOf(page, "https://en.wikipedia.org/wiki/Human_brain")).toBe(false);
    expect(isSourceOf(page, "https://simple.wikipedia.org/wiki/%E0%A4%A")).toBe(false);
    expect(isSourceOf(paper, "https://journals.plos.org/plosone/article?id=10.1371/journal.pone.1")).toBe(true);
  });
});

describe("Gutenberg covers", () => {
  it("finds the cover of a book page or file address, and none elsewhere", () => {
    const cover = "https://www.gutenberg.org/cache/epub/1342/pg1342.cover.medium.jpg";
    expect(gutenbergCover("https://www.gutenberg.org/ebooks/1342.epub.noimages")).toBe(cover);
    expect(gutenbergCover("https://www.gutenberg.org/cache/epub/1342/pg1342.epub")).toBe(cover);
    expect(gutenbergCover("https://en.wikipedia.org/wiki/Moon")).toBeNull();
    expect(gutenbergCover(undefined)).toBeNull();
  });
});
