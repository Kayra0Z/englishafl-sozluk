import { describe, expect, it } from "vitest";
import { describeForm, ruleCandidates } from "./lemma";

const lemmas = (word: string) => ruleCandidates(word).map((c) => c.lemma);

describe("ruleCandidates", () => {
  it("strips -s, -es and -ies", () => {
    expect(lemmas("cats")).toContain("cat");
    expect(lemmas("watches")).toContain("watch");
    expect(lemmas("cries")).toContain("cry");
    expect(lemmas("glass")).not.toContain("glas");
  });

  it("handles -ed and -ing with e-restore and doubled consonants", () => {
    expect(lemmas("baked")).toContain("bake");
    expect(lemmas("stopped")).toContain("stop");
    expect(lemmas("carried")).toContain("carry");
    expect(lemmas("making")).toContain("make");
    expect(lemmas("running")[0]).toBe("run");
    expect(lemmas("lying")).toContain("lie");
  });

  it("handles -er/-est and the possessive", () => {
    expect(lemmas("bigger")[0]).toBe("big");
    expect(lemmas("happiest")[0]).toBe("happy");
    expect(lemmas("nicer")).toContain("nice");
    expect(ruleCandidates("teacher's")[0]).toEqual({ lemma: "teacher", code: "pos" });
  });

  it("ignores surrounding punctuation and never returns the word itself", () => {
    expect(lemmas("“running,”")[0]).toBe("run");
    expect(lemmas("run")).toEqual([]);
  });
});

describe("describeForm", () => {
  it("says what the form is, in Turkish", () => {
    expect(describeForm("running", { lemma: "run", code: "v.ing" })).toBe("running, run fiilinin -ing hâli");
    expect(describeForm("mice", { lemma: "mouse", code: "n.pl" })).toBe("mice, mouse isminin çoğulu");
    expect(describeForm("better", { lemma: "good", code: "a.er" })).toBe(
      "better, good sıfatının karşılaştırma derecesi",
    );
    expect(describeForm("went", { lemma: "go", code: "v" })).toBe("went, go fiilinin bir çekimi");
    expect(describeForm("cats", { lemma: "cat", code: "" })).toBe("cats, cat kelimesinin bir çekimi");
  });
});
