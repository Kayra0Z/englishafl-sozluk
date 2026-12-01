import { type ComponentType, lazy } from "react";
import { SearchScreen } from "../features/sozluk/SearchScreen";
import type { RouteToken, TabId } from "./nav";
import type { SHELL } from "./strings";

type ScreenComponent = ComponentType<{ params: string[] }>;

export const loadWordScreen = () => import("../features/sozluk/WordScreen");

export const ROOTS: Record<TabId, ScreenComponent> = {
  sozluk: SearchScreen,
  listeler: lazy(() => import("../features/listeler/ListsScreen").then((m) => ({ default: m.ListsScreen }))),
  oku: lazy(() => import("../features/oku/LibraryScreen").then((m) => ({ default: m.LibraryScreen }))),
};

interface EmptyPane {
  icon: string;

  text: (t: (typeof SHELL)["tr"]) => { title: string; description: string };
}

export const PANES: Record<TabId, { max: 1 | 2 | 3; middle?: RouteToken; empty: EmptyPane[] }> = {
  sozluk: {
    max: 2,
    empty: [{ icon: "dictionary", text: (t) => ({ title: t.pickWord, description: t.pickWordSearch }) }],
  },
  listeler: {
    max: 3,
    middle: "liste",
    empty: [
      { icon: "format_list_bulleted", text: (t) => ({ title: t.pickList, description: t.pickListText }) },
      { icon: "dictionary", text: (t) => ({ title: t.pickWord, description: t.pickWordList }) },
    ],
  },
  oku: { max: 1, empty: [] },
};

export const IMMERSIVE: ReadonlySet<RouteToken> = new Set(["kitap", "calis", "yazim"]);

export const SCREENS: Record<RouteToken, ScreenComponent> = {
  kelime: lazy(() => loadWordScreen().then((m) => ({ default: m.EnglishWord }))),
  de: lazy(() => loadWordScreen().then((m) => ({ default: m.GermanWord }))),
  liste: lazy(() => import("../features/listeler/ListScreen").then((m) => ({ default: m.ListScreen }))),
  calis: lazy(() => import("../features/listeler/StudyScreen").then((m) => ({ default: m.StudyScreen }))),
  yazim: lazy(() => import("../features/listeler/SpellingScreen").then((m) => ({ default: m.SpellingScreen }))),
  kitap: lazy(() => import("../features/oku/ReaderScreen").then((m) => ({ default: m.ReaderScreen }))),
  bilgi: lazy(() => import("../features/oku/BookScreen").then((m) => ({ default: m.BookScreen }))),
  notlar: lazy(() => import("../features/oku/NotebookScreen").then((m) => ({ default: m.NotebookScreen }))),
  ayarlar: lazy(() => import("../features/ayarlar/SettingsScreen").then((m) => ({ default: m.SettingsScreen }))),
  ayar: lazy(() => import("../features/ayarlar/SettingsPage").then((m) => ({ default: m.SettingsPage }))),
};
