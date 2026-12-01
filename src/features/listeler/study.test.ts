import { describe, expect, it } from "vitest";
import { studyDayStart } from "./entries";
import {
  addFresh,
  answer,
  answered,
  answerPractice,
  blank,
  bury,
  type CardFields,
  exampleFor,
  findWord,
  frontOf,
  intervals,
  LEARN_AHEAD,
  practice,
  rate,
  remaining,
  span,
  startSession,
  studiedToday,
} from "./study";

const at = (iso: string) => new Date(iso);
const MIN = 60_000;
const DAY = 86_400_000;

const reviewCard = (word: string, due: number): CardFields => ({
  word,
  due,
  state: 2,
  stability: 10,
  difficulty: 5,
  reps: 3,
  lapses: 0,
  scheduledDays: 10,
  learningSteps: 0,
  lastReview: due - 10 * DAY,
});

describe("rate", () => {
  it("starts a new word in learning; Tekrar brings it back in a minute, Kolay in days", () => {
    const now = at("2026-11-09T10:00:00");
    const again = rate("run", undefined, 1, now);
    expect(again.card.state).toBe(1);
    expect(again.card.due - now.getTime()).toBe(MIN);
    expect(again.review).toMatchObject({ rating: 1, state: 0, at: now.getTime() });
    const easy = rate("run", undefined, 4, now);
    expect(easy.card.state).toBe(2);
    expect(easy.card.due - now.getTime()).toBeGreaterThanOrEqual(DAY);
  });

  it("round-trips a stored card: a review card answered İyi goes further out, Tekrar relearns", () => {
    const now = at("2026-11-09T10:00:00");
    const card = reviewCard("candid", now.getTime());
    const good = rate("candid", card, 3, now);
    expect(good.card.due - now.getTime()).toBeGreaterThan(5 * DAY);
    expect(good.card.reps).toBe(4);
    const again = rate("candid", card, 1, now);
    expect(again.card.state).toBe(3);
    expect(again.card.lapses).toBe(1);
  });
});

describe("intervals / span", () => {
  it("labels each answer's interval in Turkish", () => {
    const labels = intervals(undefined, at("2026-11-09T10:00:00"));
    expect(labels[1]).toBe("1 dk");
    expect(labels[3]).toBe("10 dk");
    expect(labels[4]).toMatch(/gün$/);
  });

  it("rounds like a person says it", () => {
    expect(span(20_000)).toBe("1 dk");
    expect(span(3 * 3_600_000)).toBe("3 sa");
    expect(span(4 * DAY)).toBe("4 gün");
    expect(span(65 * DAY)).toBe("2 ay");
    expect(span(1.5 * 365 * DAY)).toBe("1,5 yıl");
    expect(span(23.6 * 3_600_000)).toBe("1 gün");
    expect(span(59.6 * 60_000)).toBe("1 sa");
    expect(span(358 * DAY)).toBe("1 yıl");
  });
});

describe("studyDayStart / studiedToday", () => {
  it("starts the study day at 04:00", () => {
    expect(new Date(studyDayStart(at("2026-11-09T10:00:00").getTime())).toString()).toBe(
      at("2026-11-09T04:00:00").toString(),
    );
    expect(new Date(studyDayStart(at("2026-11-10T02:30:00").getTime())).toString()).toBe(
      at("2026-11-09T04:00:00").toString(),
    );
  });

  it("counts today's new words and reviews", () => {
    const now = at("2026-11-09T22:00:00");
    const t = (iso: string) => at(iso).getTime();
    const log = [
      { at: t("2026-11-09T03:00:00"), state: 0 as const },
      { at: t("2026-11-09T09:00:00"), state: 0 as const },
      { at: t("2026-11-09T09:01:00"), state: 1 as const },
      { at: t("2026-11-09T09:02:00"), state: 2 as const },
    ];
    expect(studiedToday(log, now)).toEqual({ fresh: 1, reviews: 1 });
  });
});

describe("a session", () => {
  const now = at("2026-11-09T10:00:00");
  const words = ["abate", "candid", "run", "grasp", "house"];
  const cards = new Map<string, CardFields>([
    ["candid", reviewCard("candid", now.getTime() - DAY)],
    ["run", reviewCard("run", now.getTime() + 3 * 3_600_000)],
    ["grasp", reviewCard("grasp", now.getTime() + 3 * DAY)],
  ]);

  it("shows due reviews first (earliest first), then new words up to the limit", () => {
    const s = startSession(words, cards, { fresh: 1, reviews: 10 }, now);
    expect([s.current, ...s.pending]).toEqual(["candid", "run", "abate"]);
    expect(s.freshLeft).toBe(0);
    expect(remaining(s)).toBe(3);
  });

  it("caps reviews at the limit", () => {
    const s = startSession(words, cards, { fresh: 0, reviews: 1 }, now);
    expect([s.current, ...s.pending]).toEqual(["candid"]);
  });

  it("brings a word answered Tekrar back after its step, learning ahead when nothing else is left", () => {
    let s = startSession(["abate"], new Map(), { fresh: 5, reviews: 10 }, now);
    expect(s.current).toBe("abate");
    const first = rate("abate", undefined, 1, now);
    s = answer(s, first.card, 1, now);
    expect(s.current).toBe("abate");
    const second = rate("abate", first.card, 4, now);
    s = answer(s, second.card, 4, now);
    expect(s.current).toBeNull();
    expect(answered(s)).toBe(2);
    expect(s.answers).toEqual({ 1: 1, 2: 0, 3: 0, 4: 1 });
  });

  it("puts a learning card back when it's due, ahead of the line", () => {
    let s = startSession(["abate", "house"], new Map(), { fresh: 5, reviews: 10 }, now);
    const first = rate("abate", undefined, 1, now);
    s = answer(s, first.card, 1, now);
    expect(s.current).toBe("house");
    const later = new Date(now.getTime() + 2 * MIN);
    const second = rate("house", undefined, 3, later);
    s = answer(s, second.card, 3, later);
    expect(s.current).toBe("abate");
  });

  it("ends when the only learning card is further away than learning ahead", () => {
    let s = startSession(["abate"], new Map(), { fresh: 5, reviews: 10 }, now);
    const card = { ...rate("abate", undefined, 3, now).card, due: now.getTime() + LEARN_AHEAD + MIN };
    s = answer(s, card, 3, now);
    expect(s.current).toBeNull();
    expect(s.learning).toHaveLength(1);
  });

  it("adds more new words on request", () => {
    let s = startSession(words, cards, { fresh: 1, reviews: 0 }, now);
    s = addFresh(s, words, 10, now);
    expect([s.current, ...s.pending]).toEqual(["abate", "house"]);
  });
});

describe("card sides", () => {
  it("asks with the side the setting names", () => {
    expect(frontOf(undefined, "word")).toBe("word");
    expect(frontOf({ reps: 3 }, "meaning")).toBe("meaning");
  });

  it("alternates with the answer count when mixed", () => {
    expect(frontOf(undefined, "mixed")).toBe("word");
    expect(frontOf({ reps: 1 }, "mixed")).toBe("meaning");
    expect(frontOf({ reps: 2 }, "mixed")).toBe("word");
  });

  it("blanks the word and its inflected form in a sentence", () => {
    expect(blank("He was running late.", "run")).toBe("He was _____ late.");
    expect(blank("Nothing here.", "abate")).toBeNull();
    expect(blank("Is it a+b?", "a+b")).toBe("Is it _____?");
  });
});

describe("missed words", () => {
  it("keeps each word answered Tekrar once, in order", () => {
    const now = new Date(2026, 10, 10, 12);
    let s = startSession(["abate", "house"], new Map(), { fresh: 5, reviews: 10 }, now);
    s = answer(s, rate("abate", undefined, 1, now).card, 1, now);
    s = answer(s, rate("house", undefined, 3, now).card, 3, now);
    expect(s.missed).toEqual(["abate"]);
  });
});

describe("the word in a sentence", () => {
  it("finds irregular forms as whole words, not inside other words", () => {
    expect(blank("She ran home.", "run", ["runs", "ran", "running"])).toBe("She _____ home.");
    expect(findWord("A random pick.", "run", ["ran"])).toBeNull();
    expect(findWord("They went out.", "go", ["went", "gone"])).toEqual({ index: 5, length: 4 });
  });

  it("prefers the longer form when two start the same", () => {
    expect(blank("It was written.", "write", ["writ", "written"])).toBe("It was _____.");
  });
});

describe("examples on a card", () => {
  it("shows another example on each review, and none without any", () => {
    const rows = ["a", "b", "c"];
    expect(exampleFor(rows, undefined)).toBe("a");
    expect(exampleFor(rows, { reps: 1 })).toBe("b");
    expect(exampleFor(rows, { reps: 4 })).toBe("b");
    expect(exampleFor([], { reps: 2 })).toBeUndefined();
  });
});

describe("practice round (Yanlışları tekrar gör)", () => {
  const now = new Date("2026-11-10T12:00:00");

  it("goes through the missed words, bringing a word answered Tekrar back at the end", () => {
    let s = practice(["abate", "house"], new Map(), now);
    expect(s.isPractice).toBe(true);
    expect(s.current).toBe("abate");
    s = answerPractice(s, 1, now);
    expect(s.current).toBe("house");
    s = answerPractice(s, 3, now);
    expect(s.current).toBe("abate");
    s = answerPractice(s, 3, now);
    expect(s.current).toBeNull();
    expect(s.missed).toEqual(["abate"]);
    expect(answered(s)).toBe(3);
  });

  it("keeps the cards as they were", () => {
    const cards = new Map([["abate", rate("abate", undefined, 1, now).card]]);
    const s = answerPractice(practice(["abate"], cards, now), 4, now);
    expect(s.cards.get("abate")).toBe(cards.get("abate"));
  });

  it("buries the current word for today without writing an answer", () => {
    const s0 = startSession(["alpha", "beta", "gamma"], new Map(), { fresh: 10, reviews: 10 }, now);
    expect(s0.current).toBe("alpha");
    const s1 = bury(s0, now);
    expect(s1.current).toBe("beta");
    expect(answered(s1)).toBe(0);
    expect(remaining(s1)).toBe(2);
  });
});
