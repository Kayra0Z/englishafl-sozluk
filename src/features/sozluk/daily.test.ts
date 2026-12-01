import { describe, expect, it } from "vitest";
import { dayOf, pickResurfaced, RESURFACE_EVERY, recordShown } from "./daily";

describe("Tekrar karşınızda", () => {
  const today = dayOf(new Date("2026-11-11T10:00:00"));

  it("brings back the most looked-up unsaved word", () => {
    const candidates = [
      { word: "abate", lookups: 2 },
      { word: "candid", lookups: 4 },
      { word: "once", lookups: 1 },
    ];
    expect(pickResurfaced(candidates, {}, today)).toBe("candid");
  });

  it("keeps today's word all day, and leaves a word alone for two weeks after", () => {
    const candidates = [
      { word: "abate", lookups: 2 },
      { word: "candid", lookups: 4 },
    ];
    expect(pickResurfaced(candidates, { abate: today }, today)).toBe("abate");
    expect(pickResurfaced(candidates, { candid: today - 3 }, today)).toBe("abate");
    expect(pickResurfaced(candidates, { candid: today - RESURFACE_EVERY }, today)).toBe("candid");
  });

  it("has nothing to bring back when no word was looked up twice", () => {
    expect(pickResurfaced([{ word: "once", lookups: 1 }], {}, today)).toBeNull();
    expect(pickResurfaced([], {}, today)).toBeNull();
  });

  it("forgets words whose time away is over when recording", () => {
    expect(recordShown({ old: today - RESURFACE_EVERY, recent: today - 1 }, "candid", today)).toEqual({
      recent: today - 1,
      candid: today,
    });
  });

  it("gives the same day number all day", () => {
    expect(dayOf(new Date("2026-11-11T00:10:00"))).toBe(dayOf(new Date("2026-11-11T23:50:00")));
  });
});
