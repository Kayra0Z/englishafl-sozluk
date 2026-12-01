import { describe, expect, it } from "vitest";
import { sitemapFiles, sitemapWords } from "./sitemap";

describe("sitemap", () => {
  it("keeps common words with translations, most common first", () => {
    const words = sitemapWords([
      ["rare", [["nadir", 0]], "", 12],
      ["run", [["koşmak", 0]], "", 55],
      ["the", [["o", 0]], "", 72],
      ["empty", [], "", 50],
      ["no zipf", [["x", 0]]],
      ["and/or", [["ve/veya", 0]], "", 50],
    ]);
    expect(words).toEqual(["the", "run"]);
  });

  it("prioritizes curated exam words when provided, skipping words missing from the dictionary", () => {
    const rows: Parameters<typeof sitemapWords>[0] = [
      ["mitigate", [["hafifletmek", 0]], "", 28],
      ["run", [["koşmak", 0]], "", 55],
      ["empty", [], "", 50],
    ];
    expect(sitemapWords(rows, ["mitigate", "nonexistent", "empty", "Mitigate", "run"])).toEqual(["mitigate", "run"]);
  });

  it("lists the home page first and escapes addresses", () => {
    const files = sitemapFiles(["don't", "look up"]);
    expect(Object.keys(files)).toEqual(["sitemap-1.xml", "sitemap.xml"]);
    expect(files["sitemap-1.xml"]).toContain("<loc>https://sozluk.englishafl.site/</loc>");
    expect(files["sitemap-1.xml"]).toContain("<loc>https://sozluk.englishafl.site/sozluk/kelime/don&apos;t</loc>");
    expect(files["sitemap-1.xml"]).toContain("/sozluk/kelime/look%20up</loc>");
    expect(files["sitemap.xml"]).toContain("<sitemapindex");
    expect(files["sitemap.xml"]).toContain("<loc>https://sozluk.englishafl.site/sitemap-1.xml</loc>");
  });

  it("splits large sets into files under Google's limit", () => {
    const files = sitemapFiles(Array.from({ length: 100_000 }, (_, i) => `w${i}`));
    expect(Object.keys(files)).toEqual(["sitemap-1.xml", "sitemap-2.xml", "sitemap-3.xml", "sitemap.xml"]);
  });
});
