import { describe, expect, it } from "vitest";
import { opensOnWord, RESUME_FOR, resumeTarget } from "./resume";

const now = 1_000_000_000;
const book = { key: "/oku/kitap/12", at: now - 60_000 };

describe("resumeTarget", () => {
  it("reopens the book on a plain launch", () => {
    expect(resumeTarget(book, now, "/", "")).toBe("/oku/kitap/12");
  });

  it("opens what the URL names otherwise", () => {
    expect(resumeTarget(book, now, "/sozluk/kelime/run", "")).toBeUndefined();
    expect(resumeTarget(book, now, "/oku", "")).toBeUndefined();
    expect(resumeTarget(book, now, "/", "?ac=paylasim")).toBeUndefined();
  });

  it("forgets after a day", () => {
    expect(resumeTarget({ ...book, at: now - RESUME_FOR - 1 }, now, "/", "")).toBeUndefined();
    expect(resumeTarget({ ...book, at: now + 60_000 }, now, "/", "")).toBeUndefined();
  });

  it("only reopens a reader path", () => {
    expect(resumeTarget({ ...book, key: "/oku/bilgi/12" }, now, "/", "")).toBeUndefined();
    expect(resumeTarget(undefined, now, "/", "")).toBeUndefined();
  });
});

describe("opensOnWord", () => {
  it("lets a link to a word open the word before onboarding", () => {
    expect(opensOnWord("/sozluk/kelime/run")).toBe(true);
    expect(opensOnWord("/sozluk/kelime/look%20up")).toBe(true);
    expect(opensOnWord("/")).toBe(false);
    expect(opensOnWord("/sozluk")).toBe(false);
    expect(opensOnWord("/sozluk/kelime/run/kelime/walk")).toBe(false);
    expect(opensOnWord("/listeler/liste/3")).toBe(false);
  });
});
