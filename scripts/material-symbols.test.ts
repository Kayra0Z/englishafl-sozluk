import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { collectIconNames, materialSymbols, selfHostedTags } from "./material-symbols";

describe("collectIconNames", () => {
  const names = collectIconNames("src");

  it("finds icons in every supported form", () => {
    expect(names).toContain("arrow_back");
    expect(names).toContain("format_list_bulleted");
    expect(names).toContain("cloud_off");
    expect(names).toContain("dictionary");
  });

  it("returns a sorted, de-duplicated list (Google Fonts requirement)", () => {
    expect(names).toEqual([...new Set(names)].sort());
  });

  it("fills the icon_names parameter, not other mentions of the placeholder", () => {
    const hook = materialSymbols("src").transformIndexHtml as unknown as { handler: (html: string) => string };
    const html = hook.handler('<!-- __ICON_NAMES__ --><link href="x?icon_names=__ICON_NAMES__&display=block">');
    expect(html).toContain(`icon_names=${names.join(",")}&display`);
    expect(html).toContain("<!-- __ICON_NAMES__ -->");
  });
});

describe("selfHostedTags", () => {
  it("points Google's CSS at our file and preloads it", () => {
    const css =
      "@font-face { font-family: 'Material Symbols Outlined'; src: url(https://fonts.gstatic.com/l/font?kit=x) format('woff2'); }";
    const tags = selfHostedTags(css, "/assets/material-symbols-ab12cd34.woff2");
    expect(tags).toContain("src: url(/assets/material-symbols-ab12cd34.woff2) format('woff2')");
    expect(tags).not.toContain("gstatic");
    expect(tags).toContain('rel="preload" href="/assets/material-symbols-ab12cd34.woff2"');
  });

  it("replaces exactly index.html's Google Fonts links", () => {
    const html = readFileSync("index.html", "utf8");
    const pattern =
      /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com" \/>[\s\S]*?icon_names=__ICON_NAMES__[^>]*>/;
    const replaced = html.replace(pattern, "<!-- ours -->");
    expect(replaced).toContain("<!-- ours -->");
    expect(replaced).not.toContain("fonts.googleapis.com");
    expect(replaced).not.toContain("fonts.gstatic.com");
  });
});
