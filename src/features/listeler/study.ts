import { createEmptyCard, type Card as FsrsCard, type Grade as FsrsGrade, fsrs, generatorParameters } from "ts-fsrs";
import type { Card, Review } from "../../lib/db";
import { defineStrings, tOf, uiLocale } from "../../lib/i18n";
import type { StudyDirection } from "../../lib/settings";
import { studyDayStart } from "./entries";

export type Grade = 1 | 2 | 3 | 4;
export const GRADES: readonly Grade[] = [1, 2, 3, 4];

export type CardFields = Omit<Card, "id">;
export type ReviewFields = Omit<Review, "id" | "cardId">;

const scheduler = fsrs(generatorParameters({ enable_fuzz: true }));

const DAY = 86_400_000;

export const LEARN_AHEAD = 20 * 60_000;

function toFsrs(card: CardFields | undefined, now: Date): FsrsCard {
  if (!card) return createEmptyCard(now);
  return {
    due: new Date(card.due),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsedDays ?? 0,
    scheduled_days: card.scheduledDays ?? 0,
    learning_steps: card.learningSteps ?? 0,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    ...(card.lastReview !== undefined && { last_review: new Date(card.lastReview) }),
  };
}

const asState = (state: number): Card["state"] => (state === 1 || state === 2 || state === 3 ? state : 0);

export function rate(
  word: string,
  card: CardFields | undefined,
  grade: Grade,
  now: Date,
): { card: CardFields; review: ReviewFields } {
  const { card: next, log } = scheduler.next(toFsrs(card, now), now, grade as FsrsGrade);
  return {
    card: {
      word,
      due: next.due.getTime(),
      state: asState(next.state),
      stability: next.stability,
      difficulty: next.difficulty,
      reps: next.reps,
      lapses: next.lapses,
      scheduledDays: next.scheduled_days,
      learningSteps: next.learning_steps,
      elapsedDays: next.elapsed_days,
      ...(next.last_review && { lastReview: next.last_review.getTime() }),
    },
    review: {
      at: now.getTime(),
      rating: grade,
      state: asState(log.state),
      due: log.due.getTime(),
      stability: log.stability,
      difficulty: log.difficulty,
      scheduledDays: log.scheduled_days,
      learningSteps: log.learning_steps,
      elapsedDays: log.elapsed_days,
      lastElapsedDays: log.last_elapsed_days,
    },
  };
}

export function intervals(card: CardFields | undefined, now: Date): Record<Grade, string> {
  const preview = scheduler.repeat(toFsrs(card, now), now);
  const after = (grade: Grade) => span(preview[grade as FsrsGrade].card.due.getTime() - now.getTime());
  return { 1: after(1), 2: after(2), 3: after(3), 4: after(4) };
}

const UNITS = defineStrings({
  tr: { min: "dk", hour: "sa", day: "gün", month: "ay", year: "yıl" },
  en: { min: "min", hour: "h", day: "d", month: "mo", year: "y" },
});

export function span(ms: number): string {
  const unit = tOf(UNITS);
  const decimal = new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 1 });

  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${Math.max(1, minutes)} ${unit.min}`;
  const hours = Math.round(ms / 3_600_000);
  if (hours < 24) return `${hours} ${unit.hour}`;
  const days = Math.round(ms / DAY);
  if (days < 30) return `${days} ${unit.day}`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} ${unit.month}`;
  return `${decimal.format(days / 365)} ${unit.year}`;
}

export interface Limits {
  fresh: number;

  reviews: number;
}

export function studiedToday(reviews: readonly Pick<Review, "at" | "state">[], now: Date) {
  const start = studyDayStart(now.getTime());
  let fresh = 0;
  let due = 0;
  for (const r of reviews) {
    if (r.at < start) continue;
    if (r.state === 0) fresh++;
    else if (r.state === 2) due++;
  }
  return { fresh, reviews: due };
}

export interface Session {
  pending: string[];

  learning: { word: string; due: number }[];

  current: string | null;

  cards: ReadonlyMap<string, CardFields>;

  answers: Record<Grade, number>;

  missed: string[];

  freshLeft: number;
  startedAt: number;

  isPractice?: boolean;
}

export function startSession(
  words: readonly string[],
  cards: ReadonlyMap<string, CardFields>,
  limits: Limits,
  now: Date,
): Session {
  const dayEnd = studyDayStart(now.getTime()) + DAY;
  const due = words
    .map((word) => ({ word, card: cards.get(word) }))
    .filter((w): w is { word: string; card: CardFields } => w.card !== undefined && w.card.state !== 0)
    .filter(({ card }) => card.due < dayEnd)
    .sort((a, b) => a.card.due - b.card.due);

  const learning = due.filter(({ card }) => card.state !== 2).map(({ word, card }) => ({ word, due: card.due }));
  const reviews = due
    .filter(({ card }) => card.state === 2)
    .slice(0, Math.max(0, limits.reviews))
    .map(({ word }) => word);
  const fresh = unseen(words, cards).slice(0, Math.max(0, limits.fresh));
  const session: Session = {
    pending: [...reviews, ...fresh],
    learning,
    current: null,
    cards,
    answers: { 1: 0, 2: 0, 3: 0, 4: 0 },
    missed: [],
    freshLeft: Math.max(0, limits.fresh) - fresh.length,
    startedAt: now.getTime(),
  };
  return advance(session, now);
}

export const unseen = (words: readonly string[], cards: ReadonlyMap<string, CardFields>) =>
  words.filter((w) => (cards.get(w)?.state ?? 0) === 0);

export function advance(session: Session, now: Date): Session {
  const learning = [...session.learning].sort((a, b) => a.due - b.due);
  const [first] = learning;
  if (first && first.due <= now.getTime()) {
    return { ...session, current: first.word, learning: learning.slice(1) };
  }
  const [next, ...pending] = session.pending;
  if (next !== undefined) return { ...session, current: next, pending, learning };
  if (first && first.due <= now.getTime() + LEARN_AHEAD) {
    return { ...session, current: first.word, learning: learning.slice(1) };
  }
  return { ...session, current: null, learning };
}

export function answer(session: Session, card: CardFields, grade: Grade, now: Date): Session {
  const word = session.current;
  if (word === null) return session;
  const cards = new Map(session.cards).set(word, card);
  const isLearning = card.state === 1 || card.state === 3;
  const learning = isLearning ? [...session.learning, { word, due: card.due }] : session.learning;
  const answers = { ...session.answers, [grade]: session.answers[grade] + 1 };
  const missed = grade === 1 && !session.missed.includes(word) ? [...session.missed, word] : session.missed;
  return advance({ ...session, cards, learning, answers, missed, current: null }, now);
}

export function bury(session: Session, now: Date): Session {
  const word = session.current;
  if (word === null) return session;
  return advance(
    {
      ...session,
      current: null,
      pending: session.pending.filter((w) => w !== word),
      learning: session.learning.filter((l) => l.word !== word),
    },
    now,
  );
}

export function addFresh(session: Session, words: readonly string[], count: number, now: Date): Session {
  const queued = new Set([...session.pending, ...session.learning.map((l) => l.word)]);
  const more = unseen(words, session.cards)
    .filter((w) => !queued.has(w))
    .slice(0, count);
  return advance({ ...session, pending: [...session.pending, ...more] }, now);
}

export const remaining = (s: Session) => s.pending.length + s.learning.length + (s.current === null ? 0 : 1);

export const answered = (s: Session) => s.answers[1] + s.answers[2] + s.answers[3] + s.answers[4];

export function frontOf(card: Pick<CardFields, "reps"> | undefined, direction: StudyDirection): "word" | "meaning" {
  if (direction === "mixed") return (card?.reps ?? 0) % 2 === 0 ? "word" : "meaning";
  return direction;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function findWord(
  sentence: string,
  word: string,
  forms: readonly string[] = [],
): { index: number; length: number } | null {
  const exact = forms
    .filter((f) => f && f.toLowerCase() !== word.toLowerCase())
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex);
  const alternatives = [...(exact.length > 0 ? [`(?:${exact.join("|")})\\b`] : []), `${escapeRegex(word)}\\w*`];
  const match = new RegExp(`\\b(?:${alternatives.join("|")})`, "i").exec(sentence);
  return match ? { index: match.index, length: match[0].length } : null;
}

export function blank(sentence: string, word: string, forms: readonly string[] = []): string | null {
  const found = findWord(sentence, word, forms);
  return found ? `${sentence.slice(0, found.index)}_____${sentence.slice(found.index + found.length)}` : null;
}

export function exampleFor<T>(examples: readonly T[], card: Pick<CardFields, "reps"> | undefined): T | undefined {
  return examples.length === 0 ? undefined : examples[(card?.reps ?? 0) % examples.length];
}

export function practice(words: readonly string[], cards: ReadonlyMap<string, CardFields>, now: Date): Session {
  const session: Session = {
    pending: [...words],
    learning: [],
    current: null,
    cards,
    answers: { 1: 0, 2: 0, 3: 0, 4: 0 },
    missed: [],
    freshLeft: 0,
    startedAt: now.getTime(),
    isPractice: true,
  };
  return advance(session, now);
}

export function answerPractice(session: Session, grade: Grade, now: Date): Session {
  const word = session.current;
  if (word === null) return session;
  const pending = grade === 1 ? [...session.pending, word] : session.pending;
  const answers = { ...session.answers, [grade]: session.answers[grade] + 1 };
  const missed = grade === 1 && !session.missed.includes(word) ? [...session.missed, word] : session.missed;
  return advance({ ...session, pending, answers, missed, current: null }, now);
}
