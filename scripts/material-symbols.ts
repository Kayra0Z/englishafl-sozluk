import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

const PATTERNS = [
  /<M3eIcon\b[^>]*?\bname=(?:"([a-z0-9_]+)"|\{([^}]*)\})/g,
  /\bicon(?:Name)?\s*[:=]\s*(?:"([a-z0-9_]+)"|\{([^}]*)\})/g,
];
const LITERAL = /"([a-z0-9_]+)"/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

export function collectIconNames(srcDir: string): string[] {
  const names = new Set<string>();
  for (const file of sourceFiles(srcDir)) {
    const code = readFileSync(file, "utf8");
    for (const pattern of PATTERNS) {
      for (const [, literal, expression] of code.matchAll(pattern)) {
        if (literal) names.add(literal);
        for (const [, name] of expression?.matchAll(LITERAL) ?? []) if (name) names.add(name);
      }
    }
  }
  return [...names].sort();
}

const GOOGLE_CSS =
  "https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,400,0..1,0";

const BROWSER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

const GOOGLE_LINKS =
  /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com" \/>[\s\S]*?icon_names=__ICON_NAMES__[^>]*>/;

export function selfHostedTags(css: string, fontPath: string): string {
  const local = css.replace(/url\([^)]+\)/, `url(${fontPath})`);
  return `<link rel="preload" href="${fontPath}" as="font" type="font/woff2" crossorigin />
    <style>${local.trim()}</style>`;
}

async function download(names: string[]): Promise<{ css: string; font: Uint8Array } | undefined> {
  try {
    const cssResponse = await fetch(`${GOOGLE_CSS}&icon_names=${names.join(",")}&display=block`, {
      headers: { "user-agent": BROWSER },
    });
    const css = await cssResponse.text();
    const url = /url\(([^)]+)\)/.exec(css)?.[1];
    if (!cssResponse.ok || !url) return undefined;
    const fontResponse = await fetch(url);
    if (!fontResponse.ok) return undefined;
    return { css, font: new Uint8Array(await fontResponse.arrayBuffer()) };
  } catch {
    return undefined;
  }
}

export function materialSymbols(srcDir: string): Plugin {
  let isBuild = false;
  let tags: string | undefined;
  return {
    name: "material-symbols-subset",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    async buildStart() {
      if (!isBuild) return;
      const font = await download(collectIconNames(srcDir));
      if (!font) {
        this.warn("Material Symbols: Google Fonts unreachable, the build loads the icons from Google.");
        return;
      }
      const hash = createHash("sha256").update(font.font).digest("hex").slice(0, 8);
      const fileName = `assets/material-symbols-${hash}.woff2`;
      this.emitFile({ type: "asset", fileName, source: font.font });
      tags = selfHostedTags(font.css, `/${fileName}`);
    },
    transformIndexHtml: {
      order: "pre",
      handler: (html) =>
        tags
          ? html.replace(GOOGLE_LINKS, tags)
          : html.replace("icon_names=__ICON_NAMES__", `icon_names=${collectIconNames(srcDir).join(",")}`),
    },
  };
}
