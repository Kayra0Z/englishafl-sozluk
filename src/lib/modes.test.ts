import { describe, expect, it } from "vitest";
import { builtModes, hasFeature, MODES, modeSwitch } from "./modes";
import { defaults, migrateSettings, type Settings } from "./settings";

const link = { id: "own", label: "Own", template: "https://example.com/{q}" };

describe("settings v2", () => {
  it("keeps every v1 value and answers the first-launch questions for an existing device", () => {
    const v1 = { theme: "dark", visits: 12, linkOrder: ["tureng"], customLinks: [link], studyDirection: "tr-en" };
    expect(migrateSettings(v1, 1)).toEqual({
      ...v1,
      uiLanguage: "tr",
      mode: "tr-en",
      onboarded: true,
      studyDirection: "meaning",
    });
  });

  it("names card directions by side", () => {
    expect(migrateSettings({ studyDirection: "en-tr" }, 1).studyDirection).toBe("word");
    expect(migrateSettings({ studyDirection: "mixed" }, 1).studyDirection).toBe("mixed");
    expect(migrateSettings({}, 1).studyDirection).toBe("word");
  });

  it("leaves v2 settings alone", () => {
    const v2 = { mode: "en-de", onboarded: false };
    expect(migrateSettings(v2, 2)).toEqual(v2);
  });
});

describe("mode switch", () => {
  const start: Settings = {
    ...defaults,
    linkOrder: ["tureng"],
    customLinks: [link],
    offlineDictionary: "abc",
    readerVoice: "Daniel",
    resurfaced: { run: 3 },
  };

  it("keeps the old mode's own settings and starts the new one from its defaults", () => {
    const next = modeSwitch(start, "en-en");
    expect(next.mode).toBe("en-en");
    expect(next.byMode?.["tr-en"]).toEqual({
      linkOrder: ["tureng"],
      linkHidden: [],
      customLinks: [link],
      offlineDictionary: "abc",
    });
    expect(next.linkOrder).toEqual([]);
    expect(next.customLinks).toEqual([]);
    expect(next.offlineDictionary).toBe("");
    expect(next).not.toHaveProperty("readerVoice");
  });

  it("brings a mode's settings back", () => {
    const away = { ...start, ...modeSwitch(start, "en-en") } as Settings;
    const back = modeSwitch(away, "tr-en");
    expect(back.linkOrder).toEqual(["tureng"]);
    expect(back.customLinks).toEqual([link]);
    expect(back.offlineDictionary).toBe("abc");
  });

  it("swaps the space's settings when the language learned changes", () => {
    const german = modeSwitch(start, "en-de");
    expect(german.readerVoice).toBe("");
    expect(german.resurfaced).toEqual({});
    expect(german.bySpace?.en).toEqual({
      readerVoice: "Daniel",
      resurfaced: { run: 3 },
      lastBackupAt: 0,
      backupDismissedAt: 0,
    });
    const back = modeSwitch({ ...start, ...german } as Settings, "en-en");
    expect(back.readerVoice).toBe("Daniel");
    expect(back.resurfaced).toEqual({ run: 3 });
  });

  it("does nothing for the active mode", () => {
    expect(modeSwitch(start, "tr-en")).toEqual({});
  });
});

describe("modes", () => {
  it("keeps the exam features to Türkçe → English and German basic", () => {
    expect(hasFeature(MODES["tr-en"], "exam")).toBe(true);
    expect(hasFeature(MODES["en-en"], "exam")).toBe(false);
    expect(MODES["en-de"].features).toEqual(["gender"]);
  });

  it("offers only the modes whose dictionary is built", () => {
    expect(builtModes({ "tr-en": "a1", "en-en": "", "en-de": "b2" })).toEqual(["tr-en", "en-de"]);
  });
});
