import { describe, expect, it } from "vitest";
import { examKitUrl, examParts, examPromptContext, examShardOf, parseExamEntry, stripBold } from "./exam";

describe("exam helpers", () => {
  it("shards by first ASCII letter and falls back to underscore", () => {
    expect(examShardOf("mitigate")).toBe("m");
    expect(examShardOf("abandon")).toBe("a");
    expect(examShardOf("24/7")).toBe("_");
    expect(examShardOf("")).toBe("_");
  });

  it("parses compact exam rows into full ExamEntry objects", () => {
    const entry = parseExamEntry("mitigate", {
      k: ["core", "ext"],
      l: "C1",
      p: 9,
      s: [["v", "hafifletmek, azaltmak", "New policies **mitigate** climate risks.", ["alleviate", "ease"]]],
      n: "Sınavda genellikle risk/impact/damage ile birlikte sorulur.",
      pt: "mitigate + risk / impact",
      f: ["mitigation", "mitigating"],
    });
    expect(entry).toEqual({
      word: "mitigate",
      kits: ["core", "ext"],
      level: "C1",
      papers: 9,
      senses: [
        {
          pos: "v",
          tr: "hafifletmek, azaltmak",
          example: "New policies **mitigate** climate risks.",
          synonyms: ["alleviate", "ease"],
        },
      ],
      note: "Sınavda genellikle risk/impact/damage ile birlikte sorulur.",
      pattern: "mitigate + risk / impact",
      family: ["mitigation", "mitigating"],
    });
  });

  it("splits bold spans and strips markdown emphasis cleanly", () => {
    expect(examParts("Policies **mitigate** the **risk**.")).toEqual([
      { text: "Policies ", bold: false, start: 0 },
      { text: "mitigate", bold: true, start: 9 },
      { text: " the ", bold: false, start: 21 },
      { text: "risk", bold: true, start: 26 },
      { text: ".", bold: false, start: 34 },
    ]);
    expect(stripBold("Policies **mitigate** the risk.")).toBe("Policies mitigate the risk.");
  });

  it("links specialized kits to their englishafl.site list page", () => {
    expect(examKitUrl(["core"]).url).toContain("ydt-kelime-listesi");
    expect(examKitUrl(["pv"]).url).toContain("ydt-phrasal-verb-listesi");
    expect(examKitUrl(["prep"]).url).toContain("ydt-preposition-listesi");
    expect(examKitUrl(["conj"]).url).toContain("ydt-baglaclar-listesi");
  });

  it("formats a compact prompt context for exam-mode AI analysis", () => {
    const entry = parseExamEntry("turn down", {
      k: ["pv"],
      l: "B2",
      p: 6,
      s: [["phrasal verb", "reddetmek, geri çevirmek", "She **turned down** the offer."]],
      eq: "reject",
    });
    const ctx = examPromptContext(entry);
    expect(ctx).toContain("CEFR B2");
    expect(ctx).toContain("6/28");
    expect(ctx).toContain("reject");
    expect(ctx).toContain("reddetmek");
  });
});
