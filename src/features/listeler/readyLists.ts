import { hasFeature, type Mode } from "../../lib/modes";

export interface ReadyList {
  id: string;

  exam?: true;
  name: string;

  count: number;

  version: string;
}

export const READY_LISTS: readonly ReadyList[] = [
  {
    id: "ydt",
    exam: true,
    name: "YDT/YDS Kelime Listesi",
    count: 1300,
    version: "2",
  },
  {
    id: "ydt-phrasal",
    exam: true,
    name: "YDT/YDS Phrasal Verbs",
    count: 160,
    version: "1",
  },
  {
    id: "ydt-prepositions",
    exam: true,
    name: "YDT/YDS Prepositions",
    count: 238,
    version: "1",
  },
  {
    id: "ydt-conjunctions",
    exam: true,
    name: "YDT/YDS Conjunctions",
    count: 65,
    version: "1",
  },
  {
    id: "ydt-extended",
    exam: true,
    name: "YDT/YDS Extended",
    count: 3239,
    version: "1",
  },
  {
    id: "cefr-b2-c1",
    name: "CEFR B2–C1",
    count: 3373,
    version: "1",
  },
  {
    id: "nawl",
    name: "NAWL Academic",
    count: 959,
    version: "1",
  },
];

export const readyListsFor = (mode: Mode): readonly ReadyList[] =>
  hasFeature(mode, "readyLists") ? READY_LISTS.filter((l) => !l.exam || hasFeature(mode, "exam")) : [];

export const dailyList = (mode: Mode): string | null =>
  !hasFeature(mode, "wordOfDay") ? null : hasFeature(mode, "exam") ? "ydt" : "cefr-b2-c1";

export const readyListUrl = (id: string) => `/lists/${id}.txt`;

export function parseReadyList(text: string): string[] {
  const words = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return [...new Set(words)];
}

const loaded = new Map<string, Promise<string[]>>();

export function loadReadyList(id: string): Promise<string[]> {
  let words = loaded.get(id);
  if (!words) {
    words = fetch(readyListUrl(id)).then(async (response) => {
      if (!response.ok || !response.headers.get("content-type")?.startsWith("text/plain")) throw new Error("list");
      return parseReadyList(await response.text());
    });
    words.catch(() => loaded.delete(id));
    loaded.set(id, words);
  }
  return words;
}
