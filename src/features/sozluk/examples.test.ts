import { describe, expect, it } from "vitest";
import { mergeExamples, pickExamples } from "./examples";

describe("pickExamples", () => {
  const shard = { run: [["I run a lot.", "Çok koşarım."] as [string, string]] };

  it("finds a word's sentences whatever its case", () => {
    expect(pickExamples(shard, " Run ")).toEqual([["I run a lot.", "Çok koşarım."]]);
  });

  it("gives nothing for a word without examples or a missing shard", () => {
    expect(pickExamples(shard, "rural")).toEqual([]);
    expect(pickExamples(null, "run")).toEqual([]);
  });
});

describe("mergeExamples", () => {
  const row = (text: string): [string, string] => [text, `${text} (tr)`];

  it("takes two of the word's own, then one from each form in turn", () => {
    const own = [row("a1"), row("a2"), row("a3")];
    const ran = [row("b1"), row("b2")];
    const running = [row("c1")];
    expect(mergeExamples([own, ran, running]).map((r) => r[0])).toEqual(["a1", "a2", "b1", "c1"]);
  });

  it("fills up with the word's own when the forms have few, each sentence once", () => {
    expect(mergeExamples([[row("a1"), row("a2"), row("a3")], [row("a1")]]).map((r) => r[0])).toEqual([
      "a1",
      "a2",
      "a3",
    ]);
  });

  it("works from forms alone", () => {
    expect(mergeExamples([[], [row("b1")]], 2).map((r) => r[0])).toEqual(["b1"]);
  });
});
