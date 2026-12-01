import { describe, expect, it } from "vitest";
import { fileNameOf, linkFrom, sharedWord } from "./link";

describe("sharedWord", () => {
  it("takes a word or a short phrase", () => {
    expect(sharedWord("  serendipity ")).toBe("serendipity");
    expect(sharedWord("give  up")).toBe("give up");
    expect(sharedWord("koşmak")).toBe("koşmak");
  });

  it("leaves pages, sentences and other text to the library", () => {
    expect(sharedWord("A title https://example.com/a")).toBeUndefined();
    expect(sharedWord("this is a whole sentence here")).toBeUndefined();
    expect(sharedWord("12345")).toBeUndefined();
  });
});

describe("fileNameOf", () => {
  it("takes the last part of the path, decoded", () => {
    expect(fileNameOf("https://example.com/books/Moby%20Dick.epub?x=1")).toBe("Moby Dick.epub");
    expect(fileNameOf("https://example.com/")).toBe("kitap");
  });

  it("survives a stray % in the path", () => {
    expect(fileNameOf("https://example.com/100%.pdf")).toBe("100%.pdf");
    expect(fileNameOf("https://example.com/%E0%A4%A.pdf")).toBe("%E0%A4%A.pdf");
  });
});

describe("linkFrom", () => {
  it("finds an address in shared text, and adds https:// to a bare one", () => {
    expect(linkFrom("Read this https://example.com/a?b=1 now")).toBe("https://example.com/a?b=1");
    expect(linkFrom("example.com/a")).toBe("https://example.com/a");
    expect(linkFrom("not a link")).toBeUndefined();
  });
});
