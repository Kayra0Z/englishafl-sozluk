import type { Card, ListEntry, ListSort } from "../../lib/db";
import { tOf } from "../../lib/i18n";
import { foldTr } from "../sozluk/dictionary";
import { LISTS } from "./strings";

export interface WordInfo {
  summary: string;

  zipf: number;
}

const SORTS: readonly ListSort[] = ["added", "alpha", "frequency", "difficulty", "studied", "manual"];

const needsStudy = (sort: ListSort) => sort === "difficulty" || sort === "studied";

export const sortsFor = (hasStudied: boolean): { value: ListSort; label: string }[] =>
  SORTS.filter((s) => hasStudied || !needsStudy(s)).map((value) => ({ value, label: tOf(LISTS).sorts[value] }));

export const shownSort = (sort: ListSort, hasStudied: boolean): ListSort =>
  hasStudied || !needsStudy(sort) ? sort : "added";

export const isStudied = (card: Card | undefined) => (card?.reps ?? 0) > 0;

export const KNOWN_FROM = 21;

export interface Progress {
  fresh: number;

  learning: number;

  known: number;
}

export function progressOf(
  words: readonly string[],
  cards: ReadonlyMap<string, Pick<Card, "state" | "stability">>,
): Progress {
  const out: Progress = { fresh: 0, learning: 0, known: 0 };
  for (const word of new Set(words)) {
    const card = cards.get(word);
    if (!card || card.state === 0) out.fresh++;
    else if (card.state === 2 && card.stability >= KNOWN_FROM) out.known++;
    else out.learning++;
  }
  return out;
}

const collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });

export function sortEntries(
  entries: readonly ListEntry[],
  sort: ListSort,
  info: ReadonlyMap<string, WordInfo>,
  cards: ReadonlyMap<string, Card>,
): ListEntry[] {
  const alpha = (a: ListEntry, b: ListEntry) => collator.compare(a.word, b.word);
  const zipf = (e: ListEntry) => info.get(e.word)?.zipf ?? 0;
  const card = (e: ListEntry) => cards.get(e.word);
  const hardness = (e: ListEntry) => (isStudied(card(e)) ? (card(e)?.difficulty ?? 0) : -1);
  const compare: Record<ListSort, (a: ListEntry, b: ListEntry) => number> = {
    added: (a, b) => b.addedAt - a.addedAt || alpha(a, b),
    alpha,
    frequency: (a, b) => zipf(b) - zipf(a) || alpha(a, b),
    difficulty: (a, b) => hardness(b) - hardness(a) || alpha(a, b),
    studied: (a, b) => (card(b)?.lastReview ?? 0) - (card(a)?.lastReview ?? 0) || alpha(a, b),
    manual: (a, b) => a.position - b.position || a.addedAt - b.addedAt,
  };
  return [...entries].sort(compare[sort]);
}

export function matchesQuery(entry: ListEntry, summary: string | undefined, query: string): boolean {
  const q = foldTr(query);
  if (!q) return true;
  return [entry.word, summary ?? "", entry.note ?? ""].some((text) => foldTr(text).includes(q));
}

const DAY_STARTS_AT = 4;

export function studyDayStart(now: number): number {
  const start = new Date(now);
  if (start.getHours() < DAY_STARTS_AT) start.setDate(start.getDate() - 1);
  start.setHours(DAY_STARTS_AT, 0, 0, 0);
  return start.getTime();
}

const MIN_GAP = 1e-6;

export function positionAt(positions: readonly number[], index: number): number | null {
  const before = positions[index - 1];
  const after = positions[index];
  if (before === undefined && after === undefined) return 0;
  if (before === undefined) return (after ?? 0) - 1;
  if (after === undefined) return before + 1;
  return after - before < MIN_GAP ? null : (before + after) / 2;
}
