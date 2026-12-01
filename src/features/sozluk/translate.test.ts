import { describe, expect, it } from "vitest";
import { translationRoute } from "./translate";

describe("translationRoute", () => {
  it("translates on the device when the user wants that and the model is there, online or not", () => {
    expect(translationRoute(true, "available", true)).toBe("device");
    expect(translationRoute(true, "available", false)).toBe("device");
  });

  it("offers the download only while online", () => {
    expect(translationRoute(true, "downloadable", true)).toBe("download");
    expect(translationRoute(true, "downloadable", false)).toBe("links");
  });

  it("goes online by AI when the device can't translate or the setting is off", () => {
    expect(translationRoute(true, "unavailable", true)).toBe("ai");
    expect(translationRoute(false, "available", true)).toBe("ai");
    expect(translationRoute(false, "downloadable", true)).toBe("ai");
  });

  it("has nothing to offer offline without the device", () => {
    expect(translationRoute(true, "unavailable", false)).toBe("links");
    expect(translationRoute(false, "available", false)).toBe("links");
  });
});
