import { describe, expect, it } from "vitest";
import { linkUrl, toTemplate } from "./quickLinks";

describe("toTemplate (smart paste)", () => {
  it("turns the searched word “example” into {q}", () => {
    expect(toTemplate("https://www.ldoceonline.com/dictionary/example")).toEqual({
      ok: true,
      template: "https://www.ldoceonline.com/dictionary/{q}",
    });
    expect(toTemplate(" https://site.test/search?q=Example&lang=en ")).toEqual({
      ok: true,
      template: "https://site.test/search?q={q}&lang=en",
    });
  });

  it("keeps an address that already has {q}", () => {
    expect(toTemplate("https://site.test/{q}")).toEqual({ ok: true, template: "https://site.test/{q}" });
  });

  it("explains what is wrong otherwise", () => {
    expect(toTemplate("site.test/example")).toMatchObject({ ok: false });
    expect(toTemplate("javascript:alert(1)//example")).toMatchObject({ ok: false });
    expect(toTemplate("https://site.test/search?q=run")).toEqual({
      ok: false,
      message: expect.stringContaining("example"),
    });
  });
});

it("linkUrl encodes the word", () => {
  expect(linkUrl({ id: "x", label: "X", template: "https://site.test/{q}" }, "look up")).toBe(
    "https://site.test/look%20up",
  );
});
