import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import * as client from "../src/features/sozluk/dictionary";
import { EXAMPLES_VERSION as CLIENT_EXAMPLES } from "../src/features/sozluk/examples";
import { groupsOf, homePage, type Row, render, searchKey, shardOf, shellOf, wordPage, wordPath } from "./_word";
import { EXAMPLES_VERSION, files, forgetFiles, GET, HEAD, wordOf } from "./word";

files.fetch = async (url: string) => {
  const { pathname } = new URL(url);
  const path = pathname === "/index.html" ? "index.html" : `public${decodeURIComponent(pathname)}`;
  try {
    return new Response(await readFile(path));
  } catch {
    return new Response("", { status: 404 });
  }
};
afterEach(forgetFiles);

const page = async (path: string) => {
  const response = await GET(new Request(`https://sozluk.englishafl.site${path}`));
  return { status: response.status, body: await response.text(), cache: response.headers.get("cache-control") };
};
const canonicalOf = (body: string) => /<link rel="canonical" href="([^"]*)"/.exec(body)?.[1];
const descriptionOf = (body: string) => /<meta name="description" content="([^"]*)"/.exec(body)?.[1];
const articleOf = (body: string) => /<article class="ssr-word">[\s\S]*<\/article>/.exec(body)?.[0] ?? "";
const NOINDEX = '<meta name="robots" content="noindex, follow" />';

describe("keys", () => {
  it("match dictionary.ts", () => {
    for (const text of ["Run", "  look   up ", "İstanbul", "10th", "don't", "Ça va", "a"]) {
      expect(searchKey(text)).toBe(client.searchKey(text));
      expect(shardOf(searchKey(text))).toBe(client.shardOf(client.searchKey(text)));
    }
    expect(EXAMPLES_VERSION).toBe(CLIENT_EXAMPLES);
  });

  it("word paths are the app's own (child() in nav.ts)", () => {
    expect(wordPath("look up")).toBe("/sozluk/kelime/look%20up");
    expect(wordPath("a/b&c")).toBe("/sozluk/kelime/a%2Fb%26c");
  });
});

describe("wordOf", () => {
  it("reads the rewrite's parameter, else the path", () => {
    expect(wordOf(new URL("https://x/api/word?w=look%20up"))).toBe("look up");
    expect(wordOf(new URL("https://x/sozluk/kelime/look%20up"))).toBe("look up");
    expect(wordOf(new URL("https://x/sozluk/kelime/100%"))).toBe("100%");
    expect(wordOf(new URL("https://x/api/word"))).toBe("");
  });
});

describe("GET", () => {
  it("renders a word with its own title, canonical and content", async () => {
    const { status, body, cache } = await page("/api/word?w=abandon");
    expect(status).toBe(200);
    expect(cache).toContain("s-maxage=");
    expect(body).toContain("<title>abandon ne demek? YDT/YDS anlamı | EnglishAFL Sözlük</title>");
    expect(canonicalOf(body)).toBe("https://sozluk.englishafl.site/sozluk/kelime/abandon");
    expect(body).toContain('<h1 lang="en">abandon</h1>');
    expect(body).toContain("Türkçe anlamları");
    expect(body).toContain("terk etmek");
    expect(body).toContain('<script type="module" src="/src/main.tsx"></script>');
    expect(body.indexOf('"@type":"DefinedTerm"')).toBeLessThan(body.indexOf("</head>"));
    expect(body).toContain('"@type":"BreadcrumbList"');
    expect(body).toContain('rel="preload" href="/dict/');
    const head = await HEAD(new Request("https://sozluk.englishafl.site/api/word?w=abandon"));
    expect(head.status).toBe(200);
  });

  it("keeps a word outside the exam corpus out of the index, and renders optional english and examples", async () => {
    const real = files.fetch;
    files.fetch = async (url) => {
      if (url.endsWith("/meta.json")) {
        return Response.json({ cats: ["common usage", "general", "law"], shards: ["ru", "xy"] });
      }
      if (url.endsWith("/s/ru.json")) {
        return Response.json({
          w: [
            [
              "run",
              [
                ["koşmak", 0],
                ["işletmek", 0],
                ["koşun", 0],
                ["run", 2],
              ],
              "ˈrʌn",
              60,
              [["ran", "v.past"]],
            ],
          ],
          f: [["ran", [["run", "v.past"]]]],
        });
      }
      if (url.includes("/english/") && url.endsWith("/ru.json")) {
        return Response.json({ run: ["rʌn", [["verb", [["move fast by using one's feet"]]]], []] });
      }
      if (url.includes("/examples/") && url.endsWith("/index.json")) {
        return Response.json(["ru"]);
      }
      if (url.includes("/examples/") && url.endsWith("/ru.json")) {
        return Response.json({
          run: [
            ["She runs every morning.", "Her sabah koşar."],
            ["He ran home.", "Eve koştu."],
          ],
        });
      }
      return real(url);
    };
    try {
      const { body } = await page("/api/word?w=run");
      expect(body).toContain(NOINDEX);
      expect(body.indexOf(NOINDEX)).toBeLessThan(body.indexOf("</head>"));
      expect(descriptionOf(body)).toMatch(/^run \(A1\) \/ˈrʌn\/: koşmak, işletmek\. /);
      expect(body).toContain("İngilizce tanımı");
      const article = articleOf(body);
      expect(article).not.toMatch(/koşun|, run<|>run<\/p>/);
      expect(article).not.toContain("<h3>Hukuk</h3>");
      const examples = /<h2>Örnek cümleler<\/h2><ul>([\s\S]*?)<\/ul>/.exec(article)?.[1] ?? "";
      expect(examples.match(/<li>/g)?.length).toBe(2);
    } finally {
      files.fetch = real;
    }
  });

  it("renders curated YDT/YDS exam content and CEFR code for an exam corpus word", async () => {
    const { status, body } = await page("/api/word?w=mitigate");
    expect(status).toBe(200);
    expect(body).toContain("<title>mitigate ne demek? YDT/YDS anlamı | EnglishAFL Sözlük</title>");
    expect(body).toContain("YDT/YDS anlamı");
    expect(body).toContain("YDT/YDS Sınav Anlamı");
    expect(body).toContain('"termCode":"C1"');
    expect(body).toContain("englishafl.site/sayfalar/ydt-kelime-listesi/");
    expect(body).toContain("azaltmak");
    expect(body).not.toContain('name="robots"');
    expect((await page("/api/word?w=affect")).body).not.toContain('name="robots"');

    const carryOut = (await page("/api/word?w=carry%20out")).body;
    const carryLead = /<p><strong lang="en">carry out<\/strong>: ([^<]*)<\/p>/.exec(carryOut)?.[1] ?? "";
    expect(carryLead).toContain("gerçekleştirmek");
    expect(carryOut).toContain("<h2>Türkçe anlamları</h2>");

    const abandon = (await page("/api/word?w=abandon")).body;
    const abandonLead = /<p><strong lang="en">abandon<\/strong>: ([^<]*)<\/p>/.exec(abandon)?.[1] ?? "";
    expect(abandonLead).toContain("terk etmek, bırakmak");
    expect(abandon).toContain("<h2>Türkçe anlamları</h2>");
  });

  it("noindexes a word whose letter has no exam file, though Vercel answers a missing file with the app", async () => {
    const real = files.fetch;
    files.fetch = async (url) => {
      if (url.endsWith("/meta.json")) return Response.json({ cats: ["general"], shards: ["xy"] });
      if (url.endsWith("/s/xy.json")) return Response.json({ w: [["xylophone", [["ksilofon", 0]]]], f: [] });
      const response = await real(url);
      return response.status === 404 ? real(new URL("/index.html", url).href) : response;
    };
    try {
      const { status, body, cache } = await page("/api/word?w=xylophone");
      expect(status).toBe(200);
      expect(body).toContain(NOINDEX);
      expect(cache).toContain(`s-maxage=${7 * 86_400}`);
    } finally {
      files.fetch = real;
    }
  });

  it("doesn't noindex an exam word when the exam file can't be read, and asks again soon", async () => {
    const real = files.fetch;
    files.fetch = async (url) => (url.includes("/exam/") ? new Response("", { status: 500 }) : real(url));
    try {
      const { status, body, cache } = await page("/api/word?w=affect");
      expect(status).toBe(200);
      expect(body).toContain('<h1 lang="en">affect</h1>');
      expect(body).not.toContain('name="robots"');
      expect(cache).toContain("s-maxage=60");
    } finally {
      files.fetch = real;
    }
  });

  it("renders a phrase", async () => {
    const { status, body } = await page("/api/word?w=carry%20out");
    expect(status).toBe(200);
    expect(canonicalOf(body)).toBe("https://sozluk.englishafl.site/sozluk/kelime/carry%20out");
  });

  it("shows an inflected form as its headword's page, canonical there", async () => {
    const { status, body } = await page("/api/word?w=abandoned");
    expect(status).toBe(200);
    expect(canonicalOf(body)).toBe("https://sozluk.englishafl.site/sozluk/kelime/abandon");
    expect(body).toContain("kelimesinin bir çekimidir");
  });

  it("answers an unknown word with the plain app and a 404", async () => {
    for (const w of ["qzxqzxqzx", "", "<script>alert(1)</script>"]) {
      const { status, body } = await page(`/api/word?w=${encodeURIComponent(w)}`);
      expect(status).toBe(404);
      expect(body).toContain('<div id="root"></div>');
      expect(body).not.toContain("alert(1)");
      expect(canonicalOf(body)).toBe("https://sozluk.englishafl.site/");
    }
  });

  it("falls back to the plain app when the dictionary can't be read", async () => {
    const real = files.fetch;
    files.fetch = async (url) => (url.endsWith("/index.html") ? real(url) : new Response("", { status: 500 }));
    try {
      const { status, body, cache } = await page("/api/word?w=run");
      expect(status).toBe(200);
      expect(body).toContain('<div id="root"></div>');
      expect(cache).toContain("s-maxage=60");
    } finally {
      files.fetch = real;
    }
  });

  it("is unavailable, not broken, without its template", async () => {
    const real = files.fetch;
    files.fetch = async () => new Response("", { status: 500 });
    try {
      expect((await page("/api/word?w=run")).status).toBe(503);
    } finally {
      files.fetch = real;
    }
  });
});

describe("wordPage", () => {
  it("escapes every dictionary string, in HTML and JSON-LD", () => {
    const evil = `x"><script>alert(1)</script>`;
    const result = wordPage({
      row: [evil, [[evil, 0]], evil, 40],
      cats: ["general"],
      english: { senses: [{ pos: "noun", definitions: [{ text: evil, example: evil }] }] },
      examples: [[evil, evil]],
      exam: null,
    });
    const out = render('<title>t</title><link rel="canonical" href="/" /></head><div id="root"></div>', result);
    expect(out).not.toContain("<script>alert");
    expect(out).toContain("\\u003cscript");
  });
});

describe("groupsOf", () => {
  const cats = ["common usage", "general", "law"];
  const terms = (row: Row) => groupsOf(row, cats).map((g) => `${g.label}: ${g.terms.join(", ")}`);

  it("drops the headword as its own meaning, and a group left empty", () => {
    const row: Row = [
      "run",
      [
        ["koşmak", 0],
        ["run", 0],
        ["yol", 1],
        ["Run", 2],
      ],
    ];
    expect(terms(row)).toEqual(["Yaygın kullanım: koşmak", "Genel: yol"]);
  });

  it("keeps the headword when it is the only meaning (a loanword)", () => {
    expect(terms(["vitamin", [["vitamin", 1]]])).toEqual(["Genel: vitamin"]);
  });

  it("drops plural imperatives of a listed verb, never a noun that only looks like one", () => {
    const row: Row = [
      "run",
      [
        ["koşmak", 1],
        ["koşun", 1],
        ["akmak", 1],
        ["akın", 1],
        ["geçmek", 1],
        ["geçiniz", 1],
        ["yığın", 1],
      ],
    ];
    expect(terms(row)).toEqual(["Genel: koşmak, akmak, akın, geçmek, yığın"]);
    expect(
      terms([
        "career",
        [
          ["kariyer", 1],
          ["koşun", 1],
        ],
      ]),
    ).toEqual(["Genel: kariyer, koşun"]);
  });

  it("shows eight meanings per group and six groups, general without common usage's", () => {
    const many = Array.from({ length: 12 }, (_, i): [string, number] => [`anlam${i}`, 1]);
    expect(groupsOf(["x", [["anlam0", 0], ...many]], cats)).toEqual([
      { label: "Yaygın kullanım", terms: ["anlam0"] },
      { label: "Genel", terms: many.slice(1, 9).map((t) => t[0]) },
    ]);
    const wide = Array.from({ length: 9 }, (_, i) => `c${i}`);
    expect(groupsOf(["x", wide.map((_, i): [string, number] => [`t${i}`, i])], wide)).toHaveLength(6);
  });
});

describe("render", () => {
  it("keeps a dollar sign in a word as text", () => {
    const page = wordPage({ row: ["$1 $& $' bill", [["fatura", 0]]], cats: ["general"], examples: [] });
    const out = render('<title>t</title><meta name="description" content="d" /></head><div id="root"></div>', page);
    expect(out).toContain("<title>$1 $&amp; $&#39; bill ne demek?");
    expect(out).toContain('content="$1 $&amp; $&#39; bill: fatura.');
  });
});

describe("home page", () => {
  const entries = [{ word: "despite", tr: "-e rağmen; buna karşın" }, { word: "look up" }, { word: "x<y", tr: "a<b" }];

  it("has a heading, what the app is, WebSite JSON-LD and links in the canonical form", () => {
    const home = homePage(entries);
    expect(home.canonical).toBe("https://sozluk.englishafl.site/");
    expect(home.body).toContain("<h1>EnglishAFL Sözlük</h1>");
    expect(home.body).toContain("Ücretsiz, reklamsız, hesapsız.");
    expect(home.body).toContain('<a href="https://englishafl.site/" rel="noopener">EnglishAFL</a>');
    expect(home.body).toContain('<a href="/sozluk/kelime/despite" lang="en">despite</a>: -e rağmen</li>');
    expect(home.body).toContain('<a href="/sozluk/kelime/look%20up" lang="en">look up</a></li>');
    expect(home.body).toContain("x&lt;y</a>: a&lt;b");
    const jsonLd = JSON.parse(/<script type="application\/ld\+json">(.*)<\/script>/.exec(home.head)?.[1] ?? "{}");
    expect(jsonLd).toMatchObject({
      "@type": "WebSite",
      name: "EnglishAFL Sözlük",
      url: "https://sozluk.englishafl.site/",
    });

    expect(jsonLd).not.toHaveProperty("potentialAction");
  });

  it("is hidden unless scripts are off, so the app's first screen never flashes it", () => {
    expect(homePage(entries).head).toContain(
      ".ssr-home { display: none; } @media (scripting: none) { .ssr-home { display: block; } }",
    );
  });

  it("comes out of the built shell exactly, so word pages start from the plain app", async () => {
    const template = await readFile("index.html", "utf8");
    const built = render(template, homePage(entries));
    expect(built).toContain('<div id="root"><!--ssr--><article class="ssr-word ssr-home">');
    expect(built).toContain("<title>EnglishAFL Sözlük</title>");
    expect(shellOf(built)).toBe(template);
  });

  it("is not on word pages, 404s or fallbacks rendered from the built shell", async () => {
    const real = files.fetch;
    const built = render(await readFile("index.html", "utf8"), homePage(entries));
    const withHome = async (url: string) => (url.endsWith("/index.html") ? new Response(built) : real(url));
    try {
      files.fetch = withHome;
      const word = await page("/api/word?w=despite");
      expect(word.status).toBe(200);
      expect(articleOf(word.body)).toContain('<h1 lang="en">despite</h1>');
      expect(word.body).not.toContain("ssr-home");
      expect(word.body).not.toContain('"WebSite"');
      expect(word.body.match(/<style>\s*\.ssr-word/g)).toHaveLength(1);

      const missing = await page("/api/word?w=qzxqzxqzx");
      expect(missing.status).toBe(404);
      expect(missing.body).toContain('<div id="root"></div>');
      expect(missing.body).not.toContain("<!--ssr-->");

      forgetFiles();
      files.fetch = async (url) => (url.endsWith("/index.html") ? withHome(url) : new Response("", { status: 500 }));
      expect((await page("/api/word?w=run")).body).toContain('<div id="root"></div>');
    } finally {
      files.fetch = real;
    }
  });
});
