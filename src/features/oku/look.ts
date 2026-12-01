import "@fontsource-variable/atkinson-hyperlegible-next/wght.css";
import "@fontsource-variable/atkinson-hyperlegible-next/wght-italic.css";
import "@fontsource/opendyslexic/400.css";
import "@fontsource/opendyslexic/400-italic.css";
import "@fontsource/opendyslexic/700.css";
import "@fontsource/opendyslexic/700-italic.css";
import { tOf } from "../../lib/i18n";
import { notify } from "../../lib/platform";
import type { ReaderFont, ReaderWeight, Settings } from "../../lib/settings";
import { READER } from "./strings";

export const READER_SIZE = { min: 12, max: 32 } as const;

const LINE_HEIGHTS = { narrow: "1.45", normal: "1.65", wide: "1.85" } as const;
const MARGINS = { narrow: "var(--space-3)", normal: "var(--space-6)", wide: "var(--space-10)" } as const;
const MEASURES = { narrow: "56ch", normal: "68ch", wide: "80ch" } as const;
const FONTS = {
  serif: "var(--font-serif)",
  sans: "var(--font-sans)",
  atkinson: "var(--font-atkinson)",
  dyslexic: "var(--font-dyslexic)",
} as const;

const FACES = { atkinson: '"Atkinson Hyperlegible Next Variable"', dyslexic: "OpenDyslexic" } as const;

const WEIGHTS = { normal: "400", bold: "600" } as const;
const TRACKING = { normal: "normal", wide: "0.04em", wider: "0.08em" } as const;

export function applyLook(element: HTMLElement, s: Settings) {
  element.style.setProperty("--reader-font", FONTS[s.readerFont]);
  element.style.setProperty("--reader-weight", WEIGHTS[s.readerWeight]);
  element.style.setProperty("--reader-tracking", TRACKING[s.readerTracking]);
  element.style.setProperty("--reader-size", `${s.readerSize}px`);
  element.style.setProperty("--reader-leading", LINE_HEIGHTS[s.readerLineHeight]);
  element.style.setProperty("--reader-margin", MARGINS[s.readerMargins]);
  element.style.setProperty("--reading-measure", MEASURES[s.readerMeasure]);
  element.toggleAttribute("data-justify", s.readerJustify);
  element.dataset.paragraphs = s.readerParagraphs;
}

export function checkFace(font: ReaderFont, weight: ReaderWeight) {
  if (font !== "atkinson" && font !== "dyslexic") return;
  const failed = () => notify(tOf(READER).fontFailed);
  document.fonts
    .load(`${WEIGHTS[weight]} 1em ${FACES[font]}`)
    .then((faces) => {
      if (faces.length === 0 || faces.some((face) => face.status === "error")) failed();
    })
    .catch(failed);
}

export function warmFace(font: ReaderFont, weight: ReaderWeight) {
  if (font === "atkinson" || font === "dyslexic") {
    void document.fonts.load(`${WEIGHTS[weight]} 1em ${FACES[font]}`).catch(() => undefined);
  }
}

export const LOOK_KEYS = [
  "readerFont",
  "readerWeight",
  "readerTracking",
  "readerSize",
  "readerLineHeight",
  "readerMargins",
  "readerJustify",
  "readerParagraphs",
  "readerMeasure",
] as const;
