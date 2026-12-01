import { describe, expect, it } from "vitest";
import { parseFuzzyIndex } from "../sozluk/fuzzy";
import { frequenciesFrom, WordCounter } from "./difficulty";

const COMMON = ["the 70", "a 70", "dog 50", "walk 50", "hurry 50", "to 70", "and 70", "was 70", "in 70"];
const frequencies = frequenciesFrom(parseFuzzyIndex([...COMMON, "harpoon 30", "leviathan 25"].join("\n")));

describe("WordCounter", () => {
  it("counts rare headwords (inflected forms included) and leaves names out", () => {
    const counter = new WordCounter();
    counter.add("Ahab hurried to the dog and the harpoon. Ahab was in a walk; harpoons, harpoons!");
    counter.add("The harpoon and the Leviathan, a leviathan in the walk, and a leviathan.");
    const result = counter.measure({ ...frequencies, threshold: 4 });
    expect(result?.words).toEqual([
      ["harpoon", 4],
      ["leviathan", 3],
    ]);

    expect(result?.rare).toBeCloseTo(7 / 26, 5);
  });

  it("gives no level to a text that isn't English", () => {
    const counter = new WordCounter();
    counter.add("Bir varmış bir yokmuş, evvel zaman içinde kalbur saman içinde.");
    expect(counter.measure(frequencies)).toBeUndefined();
  });
});
