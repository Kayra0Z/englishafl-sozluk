import { DICT_VERSION } from "../features/sozluk/dictVersion";
import { EN_DE_VERSION } from "../features/sozluk/enDeVersion";
import { EN_EN_VERSION } from "../features/sozluk/enEnVersion";
import {
  defaults,
  MODE_KEYS,
  type ModeId,
  type ModeSettings,
  type Settings,
  SPACE_KEYS,
  type Space,
  type SpaceSettings,
  useSettings,
} from "./settings";

export type Feature =
  | "exam"
  | "turkish"
  | "englishPanel"
  | "accents"
  | "readyLists"
  | "wordOfDay"
  | "discover"
  | "examples"
  | "gender";

export type Language = "tr" | "en" | "de";

export interface Mode {
  id: ModeId;

  known: "tr" | "en";

  learning: Space;

  label: string;
  beta: boolean;
  features: readonly Feature[];
}

export const MODES: Readonly<Record<ModeId, Mode>> = {
  "tr-en": {
    id: "tr-en",
    known: "tr",
    learning: "en",
    label: "Türkçe → English",
    beta: false,
    features: ["exam", "turkish", "englishPanel", "accents", "readyLists", "wordOfDay", "discover", "examples"],
  },
  "en-en": {
    id: "en-en",
    known: "en",
    learning: "en",
    label: "English → English",
    beta: false,
    features: ["accents", "readyLists", "wordOfDay", "discover", "examples"],
  },
  "en-de": {
    id: "en-de",
    known: "en",
    learning: "de",
    label: "English → Deutsch",
    beta: true,
    features: ["gender"],
  },
};

export const builtModes = (versions: Readonly<Record<ModeId, string>>) =>
  (Object.keys(MODES) as ModeId[]).filter((id) => versions[id] !== "");

export const MODE_IDS = builtModes({ "tr-en": DICT_VERSION, "en-en": EN_EN_VERSION, "en-de": EN_DE_VERSION });

export const orBuilt = (id: ModeId): ModeId => (MODE_IDS.includes(id) ? id : "tr-en");

export const isModeId = (v: unknown): v is ModeId => typeof v === "string" && Object.hasOwn(MODES, v);

export const hasFeature = (mode: Mode, feature: Feature) => mode.features.includes(feature);

export function textLanguage(tag: string | undefined): Language {
  const t = tag?.toLowerCase() ?? "";
  if (t.startsWith("tr")) return "tr";
  if (t.startsWith("de")) return "de";
  if (t.startsWith("en")) return "en";
  return activeMode().learning;
}

export const useMode = () => MODES[useSettings((s) => s.mode)];

export const useFeature = (feature: Feature) => hasFeature(useMode(), feature);

export const activeMode = () => MODES[useSettings.getState().mode];

export const BOOT_SPACE: Space = activeMode().learning;

const pick = <K extends keyof Settings>(s: Settings, keys: readonly K[]) =>
  Object.fromEntries(keys.map((k) => [k, s[k]])) as Pick<Settings, K>;

export function modeSwitch(s: Settings, next: ModeId): Partial<Settings> {
  const from = MODES[s.mode];
  const to = MODES[next];
  if (from.id === to.id) return {};
  const byMode = { ...s.byMode, [from.id]: pick(s, MODE_KEYS) };
  const modeValues: ModeSettings = { ...pick(defaults, MODE_KEYS), ...byMode[to.id] };
  if (from.learning === to.learning) return { mode: next, byMode, ...modeValues };
  const bySpace = { ...s.bySpace, [from.learning]: pick(s, SPACE_KEYS) };
  const spaceValues: SpaceSettings = { ...pick(defaults, SPACE_KEYS), ...bySpace[to.learning] };
  return { mode: next, byMode, bySpace, ...modeValues, ...spaceValues };
}

export const switchReopens = (next: ModeId) => MODES[next].learning !== BOOT_SPACE;

export function switchMode(next: ModeId, path = "/sozluk") {
  useSettings.setState(modeSwitch(useSettings.getState(), next));
  if (switchReopens(next)) location.replace(path);
}

export function modeFor(space: Space): ModeId {
  if (space === "de") return "en-de";
  const s = useSettings.getState();
  if (s.byMode["en-en"] && !s.byMode["tr-en"]) return "en-en";
  return orBuilt(s.uiLanguage === "en" && !s.byMode["tr-en"] ? "en-en" : "tr-en");
}
