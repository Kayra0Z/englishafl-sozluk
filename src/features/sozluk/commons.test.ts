import { describe, expect, it } from "vitest";
import { type CommonsPage, mp3Of, recordingsFrom, retryDelay } from "./commons";

const C = "https://upload.wikimedia.org/wikipedia/commons";
const file = (title: string, path: string, name = title.replace(/^File:/, "").replace(/ /g, "_")): CommonsPage => ({
  title,

  imageinfo: [
    { url: `${C}/${path}/${encodeURIComponent(name).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))}?x` },
  ],
});

describe("mp3Of", () => {
  it("points at Commons' MP3 copy of a file", () => {
    expect(mp3Of(`${C}/0/06/En-us-dog.ogg?utm_source=x`)).toBe(`${C}/transcoded/0/06/En-us-dog.ogg/En-us-dog.ogg.mp3`);
    expect(mp3Of(`${C}/1/2a/Word.mp3`)).toBe(`${C}/1/2a/Word.mp3`);
    expect(mp3Of("https://example.com/a.ogg")).toBeUndefined();
  });
});

describe("recordingsFrom", () => {
  it("takes the word's own US and UK files, not a regional one or another language's", () => {
    const pages = [
      file("File:Nl-dog.ogg", "5/56"),
      file("File:En-us-ne-dog.ogg", "e/e9"),
      file("File:en-us-dog.ogg", "0/06", "En-us-dog.ogg"),
      file("File:En-uk-dog.ogg", "1/15"),
      file("File:LL-Q1860 (eng)-Back ache-dog.wav", "6/6b"),
      { title: "File:Dog.jpg", imageinfo: [{ url: `${C}/a/aa/Dog.jpg` }] },
    ];
    expect(recordingsFrom(pages, "dog")).toEqual({
      us: `${C}/transcoded/0/06/En-us-dog.ogg/En-us-dog.ogg.mp3`,
      uk: `${C}/transcoded/1/15/En-uk-dog.ogg/En-uk-dog.ogg.mp3`,
    });
  });

  it("takes a German word's own file for both accents, then a Lingua Libre one", () => {
    const pages = [
      file("File:De-at-Kind.ogg", "2/22"),
      file("File:De-Kind.ogg", "3/33"),
      file("File:En-us-kind.ogg", "4/44"),
    ];
    const german = `${C}/transcoded/3/33/De-Kind.ogg/De-Kind.ogg.mp3`;
    expect(recordingsFrom(pages, "Kind", "de")).toEqual({ us: german, uk: german });
    const libre = recordingsFrom([file("File:LL-Q188 (deu)-Jeuwre-Kind.wav", "5/55")], "Kind", "de");
    expect(libre.us).toContain("LL-Q188");
    expect(recordingsFrom([file("File:En-us-kind.ogg", "4/44")], "Kind", "de").us).toBeUndefined();
  });

  it("leaves an accent without a recording to the device voice", () => {
    expect(recordingsFrom([file("File:en-us-tomato.ogg", "7/78", "En-us-tomato.ogg")], "tomato").uk).toBeUndefined();
  });

  it("uses a Lingua Libre recording for both when no file names an accent", () => {
    const { us, uk } = recordingsFrom([file("File:LL-Q1860 (eng)-Vealhurl-give up.wav", "d/d2")], "give up");
    expect(us).toBe(
      `${C}/transcoded/d/d2/LL-Q1860_%28eng%29-Vealhurl-give_up.wav/LL-Q1860_%28eng%29-Vealhurl-give_up.wav.mp3`,
    );
    expect(uk).toBe(us);
  });

  it("finds nothing on a page without English recordings", () => {
    expect(recordingsFrom([file("File:Nl-water (Netherlands).ogg", "1/1a")], "water")).toEqual({
      us: undefined,
      uk: undefined,
    });
  });
});

describe("retryDelay", () => {
  it("waits longer each time, then gives up", () => {
    expect([0, 1, 2].map((n) => retryDelay(n))).toEqual([700, 2500, null]);
  });

  it("honours the server's Retry-After, at most five seconds", () => {
    expect(retryDelay(0, "2")).toBe(2000);
    expect(retryDelay(1, "60")).toBe(5000);
    expect(retryDelay(0, "soon")).toBe(700);
    expect(retryDelay(2, "1")).toBeNull();
  });
});
