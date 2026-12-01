import type { ReaderTheme } from "../lib/settings";

export type ThemeKey = "light" | "dark" | "sepia" | "black";

export const SURFACE_COLORS: Readonly<Record<ThemeKey, string>> = {
  light: "#fff8f1",
  dark: "#15130f",
  sepia: "#fbe5cb",
  black: "#000000",
};

let isAppDark = false;
let readerTheme: ReaderTheme = "auto";

function apply() {
  const key: ThemeKey =
    readerTheme === "sepia"
      ? "sepia"
      : readerTheme === "black"
        ? "black"
        : readerTheme === "night"
          ? "dark"
          : readerTheme === "paper"
            ? "light"
            : isAppDark
              ? "dark"
              : "light";
  document.documentElement.dataset.theme = key;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", SURFACE_COLORS[key]);
}

export function applyColorScheme(isDark: boolean): void {
  isAppDark = isDark;
  apply();
}

export function setReaderTheme(theme: ReaderTheme): void {
  if (theme === readerTheme) return;
  readerTheme = theme;
  apply();
}
