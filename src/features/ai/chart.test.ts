import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDisposableCache } from "../../lib/db";
import { cachedChart, loadChart } from "./chart";
import type { Chart } from "./tasks";

const SAMPLE: Chart = {
  senses: [
    {
      pos: "fiil",
      meaning: "hafifletmek, azaltmak",
      example: "New policies help mitigate climate risks.",
      exampleTr: "Yeni politikalar iklim risklerini hafifletmeye yardımcı olur.",
      synonyms: ["alleviate", "ease"],
    },
  ],
  collocations: ["mitigate risks", "mitigate the impact"],
  family: ["mitigation (isim)"],
  confusables: [],
  notes: ["Sınavda genellikle risk, impact ve damage ile birlikte görülür."],
};

describe("loadChart prebuilt static charts", () => {
  beforeEach(async () => {
    await clearDisposableCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads a shipped static chart without hitting /api/ai and caches it in IndexedDB", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(SAMPLE), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const res = await loadChart("Mitigate", "sinav");
    expect(res).toEqual({ ok: true, chart: SAMPLE });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/charts/tr-en/sinav/mitigate.json");

    fetchMock.mockClear();
    await vi.waitFor(async () => {
      expect(await cachedChart("mitigate", "sinav")).toEqual(SAMPLE);
    });
    const second = await loadChart("mitigate", "sinav");
    expect(second).toEqual({ ok: true, chart: SAMPLE });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
