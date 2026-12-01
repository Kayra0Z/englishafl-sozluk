import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { schemeColors } from "./scheme";
import { SURFACE_COLORS } from "./theme";

function contrast(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

const THEMES = {
  Kağıt: schemeColors(false),
  Sepya: schemeColors(false, "sepia"),
  Gece: schemeColors(true),
  Siyah: schemeColors(true, "black"),
};

const PAIRS: [string, string, number][] = [
  ["on-surface", "surface", 7],
  ["on-surface-variant", "surface", 4.5],
  ["on-surface-variant", "surface-container", 4.5],
  ["primary", "surface", 4.5],
  ["on-secondary-container", "secondary-container", 4.5],
  ["on-surface", "surface-container-highest", 4.5],
  ["on-surface", "highlight-yellow", 4.5],
  ["on-surface", "highlight-green", 4.5],
  ["on-surface", "highlight-blue", 4.5],
  ["on-surface", "highlight-pink", 4.5],
];

const color = (scheme: Record<string, string>, name: string) =>
  scheme[name.startsWith("highlight") ? `--reader-${name}` : `--md-sys-color-${name}`] ?? "";

describe("reader themes meet WCAG contrast", () => {
  for (const [theme, scheme] of Object.entries(THEMES)) {
    it(theme, () => {
      const failing = PAIRS.map(([fg, bg, min]) => ({
        pair: `${fg} on ${bg}`,
        ratio: contrast(color(scheme, fg), color(scheme, bg)),
        min,
      }))
        .filter((p) => p.ratio < p.min)
        .map((p) => `${p.pair}: ${p.ratio.toFixed(2)} < ${p.min}`);
      expect(failing).toEqual([]);
    });
  }
});

describe("static theme stylesheet stays in sync with scheme.ts", () => {
  it("matches SURFACE_COLORS and generated m3e-theme.css", () => {
    const css = readFileSync("src/styles/m3e-theme.css", "utf8");
    expect(SURFACE_COLORS.light).toBe(THEMES.Kağıt["--md-sys-color-surface"]);
    expect(SURFACE_COLORS.dark).toBe(THEMES.Gece["--md-sys-color-surface"]);
    expect(SURFACE_COLORS.sepia).toBe(THEMES.Sepya["--md-sys-color-surface"]);
    expect(SURFACE_COLORS.black).toBe(THEMES.Siyah["--md-sys-color-surface"]);
    for (const [name, value] of Object.entries(THEMES.Kağıt)) {
      expect(css).toContain(`${name}: ${value};`);
    }
    for (const [name, value] of Object.entries(THEMES.Gece)) {
      expect(css).toContain(`${name}: ${value};`);
    }
  });
});
