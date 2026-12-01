import { type UiLanguage, useSettings } from "./settings";

export type Strings<T> = Readonly<Record<UiLanguage, T>>;

export const defineStrings = <T>(strings: { tr: T; en: NoInfer<T> }): Strings<T> => strings;

export const useT = <T>(strings: Strings<T>): T => strings[useSettings((s) => s.uiLanguage)];

export const tOf = <T>(strings: Strings<T>): T => strings[useSettings.getState().uiLanguage];

export const uiLocale = (language: UiLanguage = useSettings.getState().uiLanguage) =>
  language === "tr" ? "tr-TR" : "en-GB";

export const useUiLocale = () => uiLocale(useSettings((s) => s.uiLanguage));

export const formatPercent = (n: number) =>
  new Intl.NumberFormat(uiLocale(), { style: "percent", maximumFractionDigits: 0 }).format(n / 100);

const englishPlural = new Intl.PluralRules("en");
export const plural = (n: number, one: string, other: string) =>
  `${n.toLocaleString("en-GB")} ${englishPlural.select(n) === "one" ? one : other}`;
