import {
  argbFromHex,
  DynamicScheme,
  Hct,
  hexFromArgb,
  MaterialDynamicColors,
  TonalPalette,
  Variant,
} from "@material/material-color-utilities";

const PRIMARY = "#B4532F";
const PAPER_HUE = 92;
const SAND_HUE = 62;
const SEPIA_HUE = 75;

const dynamicColors = new MaterialDynamicColors();
const roles = [
  ...dynamicColors.allColors,
  dynamicColors.surfaceVariant(),
  dynamicColors.shadow(),
  dynamicColors.scrim(),
  dynamicColors.surfaceTint(),
];

type SurfaceTones = Record<string, number>;

const SEPIA_SURFACES: SurfaceTones = {
  background: 92,
  surface: 92,
  surface_bright: 95,
  surface_dim: 84,
  surface_container_lowest: 96,
  surface_container_low: 90,
  surface_container: 88,
  surface_container_high: 86,
  surface_container_highest: 84,
};

const BLACK_SURFACES: SurfaceTones = {
  background: 0,
  surface: 0,
  surface_dim: 0,
  surface_bright: 12,
  surface_container_lowest: 0,
  surface_container_low: 4,
  surface_container: 6,
  surface_container_high: 10,
  surface_container_highest: 14,
};

export function schemeColors(isDark: boolean, variant?: "sepia" | "black"): Record<string, string> {
  const source = Hct.fromInt(argbFromHex(PRIMARY));
  const hue = variant === "sepia" ? SEPIA_HUE : PAPER_HUE;
  const neutralPalette = TonalPalette.fromHueAndChroma(hue, variant === "sepia" ? 12 : 3);
  const scheme = new DynamicScheme({
    sourceColorHct: source,
    variant: Variant.TONAL_SPOT,
    contrastLevel: 0,
    isDark,
    specVersion: "2021",
    primaryPalette: TonalPalette.fromHct(source),
    secondaryPalette: TonalPalette.fromHueAndChroma(SAND_HUE, 14),
    neutralPalette,
    neutralVariantPalette: TonalPalette.fromHueAndChroma(hue, variant === "sepia" ? 16 : 7),
  });
  const surfaces = variant === "sepia" ? SEPIA_SURFACES : variant === "black" ? BLACK_SURFACES : {};
  const colors: Record<string, string> = {};
  for (const role of roles) {
    const tone = surfaces[role.name];
    const argb = tone === undefined ? role.getArgb(scheme) : neutralPalette.tone(tone);
    colors[`--md-sys-color-${role.name.replace(/_/g, "-").toLowerCase()}`] = hexFromArgb(argb);
  }
  return { ...colors, ...highlightColors(isDark) };
}

export const schemeCss = (isDark: boolean, variant?: "sepia" | "black") =>
  Object.entries(schemeColors(isDark, variant))
    .map(([name, value]) => `${name}: ${value};`)
    .join("");

const HIGHLIGHTS = { yellow: [100, 48], green: [145, 34], blue: [255, 34], pink: [350, 34] } as const;

function highlightColors(isDark: boolean): Record<string, string> {
  const colors: Record<string, string> = {};
  for (const [name, [hue, chroma]] of Object.entries(HIGHLIGHTS)) {
    const palette = TonalPalette.fromHueAndChroma(hue, chroma);
    colors[`--reader-highlight-${name}`] = hexFromArgb(palette.tone(isDark ? 30 : 88));
    colors[`--reader-swatch-${name}`] = hexFromArgb(palette.tone(isDark ? 70 : 60));
  }
  return colors;
}
