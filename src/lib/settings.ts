import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "auto" | "light" | "dark";
export type Accent = "en-US" | "en-GB";
export type AiMode = "free" | "byok";

export type ReaderTheme = "auto" | "paper" | "sepia" | "night" | "black";

export type ReaderFont = "serif" | "sans" | "atkinson" | "dyslexic";
export type ReaderWeight = "normal" | "bold";
export type ReaderTracking = "normal" | "wide" | "wider";
export type ReaderSpacing = "narrow" | "normal" | "wide";

export type ReaderParagraphs = "book" | "web";

export type ReaderMode = "scroll" | "pages";

export type ReaderEdges = "both" | "forward";
export type LibrarySort = "opened" | "title" | "author" | "added";
export type HighlightColor = "yellow" | "green" | "blue" | "pink";

export type UiLanguage = "tr" | "en";

export type ModeId = "tr-en" | "en-en" | "en-de";

export type Space = "en" | "de";

export interface Settings {
  uiLanguage: UiLanguage;
  mode: ModeId;

  onboarded: boolean;

  modesNoticeSeen: boolean;

  byMode: Partial<Record<ModeId, Partial<ModeSettings>>>;
  bySpace: Partial<Record<Space, Partial<SpaceSettings>>>;
  theme: ThemeMode;
  accent: Accent;
  haptics: boolean;
  aiMode: AiMode;
  aiProvider: string;
  aiKeys: Readonly<Record<string, string>>;
  aiModels: Readonly<Record<string, string>>;

  aiKey: string;

  visits: number;

  installDismissals: number;
  installDismissedAt: number;

  linkOrder: string[];
  linkHidden: string[];
  customLinks: { id: string; label: string; template: string }[];

  englishOpen: boolean;

  offlineDictionary: string;

  readerTheme: ReaderTheme;
  readerMode: ReaderMode;
  readerEdges: ReaderEdges;
  readerFont: ReaderFont;
  readerWeight: ReaderWeight;

  readerTracking: ReaderTracking;

  readerSize: number;
  readerLineHeight: ReaderSpacing;
  readerMargins: ReaderSpacing;
  readerParagraphs: ReaderParagraphs;

  readerMeasure: ReaderSpacing;
  readerJustify: boolean;

  readerHighlight: HighlightColor;

  librarySort: LibrarySort;
  libraryView: "grid" | "list";

  readerSavedWords: boolean;

  readerSpeechRate: number;

  readerFullscreen: boolean;

  readerOrientationLock: boolean;

  readerVoice: string;

  studyNew: StudyNew;
  studyReviews: StudyReviews;

  studyDirection: StudyDirection;

  studySpeak: boolean;

  lastBackupAt: number;
  backupDismissedAt: number;

  deviceTranslation: boolean;

  aiChartMode: "standart" | "sinav";

  resurfaced: Record<string, number>;
}

export type StudyDirection = "word" | "meaning" | "mixed";

export const MODE_KEYS = ["linkOrder", "linkHidden", "customLinks", "offlineDictionary"] as const;

export const SPACE_KEYS = ["readerVoice", "resurfaced", "lastBackupAt", "backupDismissedAt"] as const;
export type ModeSettings = Pick<Settings, (typeof MODE_KEYS)[number]>;
export type SpaceSettings = Pick<Settings, (typeof SPACE_KEYS)[number]>;
export type StudyNew = "0" | "10" | "20" | "40";
export type StudyReviews = "100" | "200" | "all";

export const defaults: Settings = {
  uiLanguage: "tr",
  mode: "tr-en",
  onboarded: false,
  modesNoticeSeen: false,
  byMode: {},
  bySpace: {},
  theme: "auto",
  accent: "en-US",
  haptics: true,
  aiMode: "byok",
  aiProvider: "openai",
  aiKeys: {},
  aiModels: {},
  aiKey: "",
  visits: 0,
  installDismissals: 0,
  installDismissedAt: 0,
  linkOrder: [],
  linkHidden: [],
  customLinks: [],
  englishOpen: false,
  offlineDictionary: "",
  readerTheme: "auto",
  readerMode: "scroll",
  readerEdges: "both",
  readerFont: "serif",
  readerWeight: "normal",
  readerTracking: "normal",
  readerSize: 19,
  readerLineHeight: "normal",
  readerMargins: "normal",
  readerJustify: false,
  readerParagraphs: "web",
  readerMeasure: "normal",
  readerHighlight: "yellow",
  readerSavedWords: true,
  librarySort: "opened",
  libraryView: "grid",
  readerSpeechRate: 1,
  readerFullscreen: false,
  readerOrientationLock: false,
  readerVoice: "",
  studyNew: "20",
  studyReviews: "200",
  studyDirection: "word",
  studySpeak: false,
  lastBackupAt: 0,
  backupDismissedAt: 0,
  deviceTranslation: true,
  aiChartMode: "standart",
  resurfaced: {},
};

interface SettingsStore extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
}

export function migrateSettings(persisted: unknown, version: number): Partial<Settings> {
  const s = { ...(typeof persisted === "object" && persisted !== null ? persisted : {}) } as Record<string, unknown>;
  if (version < 2) {
    s.uiLanguage = "tr";
    s.mode = "tr-en";
    s.onboarded = true;
    s.studyDirection = s.studyDirection === "tr-en" ? "meaning" : s.studyDirection === "mixed" ? "mixed" : "word";
  }
  return s as Partial<Settings>;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaults,
      set: (key, value) => set({ [key]: value } as Partial<Settings>),
    }),
    { name: "dilsozluk.settings", version: 2, migrate: migrateSettings },
  ),
);
