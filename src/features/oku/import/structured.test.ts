import { describe, expect, it } from "vitest";
import { articleData, bodyParagraphs } from "./structured";

describe("articleData", () => {
  it("takes the article's own text, headline and author, inside a @graph too", () => {
    const script = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "Home" },
        {
          "@type": ["NewsArticle"],
          headline: "Tides of the North Sea",
          author: [{ "@type": "Person", name: "A. Writer" }],
          articleBody: "First paragraph.\n\nSecond paragraph.",
        },
      ],
    });
    expect(articleData([script])).toEqual({
      body: "First paragraph.\n\nSecond paragraph.",
      headline: "Tides of the North Sea",
      author: "A. Writer",
      isPaywalled: false,
      selectors: [],
    });
  });

  it("finds Google's paywall markup: not free, and where the text is", () => {
    const script = JSON.stringify({
      "@type": "Article",
      isAccessibleForFree: "False",
      hasPart: { "@type": "WebPageElement", isAccessibleForFree: false, cssSelector: ".paywalled" },
    });
    const data = articleData([script]);
    expect(data.isPaywalled).toBe(true);
    expect(data.selectors).toEqual([".paywalled"]);
  });

  it("ignores broken scripts and data about other things", () => {
    expect(articleData(["{oops", JSON.stringify({ "@type": "Recipe", articleBody: "x" })])).toEqual({
      isPaywalled: false,
      selectors: [],
    });
  });
});

describe("bodyParagraphs", () => {
  it("splits on blank lines, or on single breaks when there are none", () => {
    expect(bodyParagraphs("One\nstill one.\n\nTwo.")).toEqual(["One still one.", "Two."]);
    expect(bodyParagraphs("One.\nTwo.")).toEqual(["One.", "Two."]);
  });
});
