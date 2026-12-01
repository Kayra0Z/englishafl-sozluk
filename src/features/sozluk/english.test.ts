import { describe, expect, it } from "vitest";
import { pickEnglish } from "./english";

const shard = {
  dog: [
    "dɒɡ",
    [
      ["noun", [["a domesticated canine", "the dog barked all night"], ["informal term for a man"]], ["domestic dog"]],
      ["verb", [["go after with the intent to catch"]], ["chase"]],
    ],
    ["dog days", "let sleeping dogs lie"],
  ],
  granted: ["", [], ["take for granted"]],
  broken: ["", [["noun", [[42]], []], "junk"], "not a list"],
};

describe("pickEnglish", () => {
  it("reads a word's meanings, British IPA and phrases", () => {
    expect(pickEnglish(shard, "Dog")).toEqual({
      ipaGb: "dɒɡ",
      meanings: [
        {
          partOfSpeech: "noun",
          definitions: [
            { definition: "a domesticated canine", example: "the dog barked all night" },
            { definition: "informal term for a man", example: undefined },
          ],
          synonyms: ["domestic dog"],
        },
        {
          partOfSpeech: "verb",
          definitions: [{ definition: "go after with the intent to catch", example: undefined }],
          synonyms: ["chase"],
        },
      ],
      phrases: ["dog days", "let sleeping dogs lie"],
    });
  });

  it("gives a word with only phrases no meanings", () => {
    expect(pickEnglish(shard, "granted")).toEqual({ ipaGb: "", meanings: [], phrases: ["take for granted"] });
  });

  it("skips malformed rows and knows no word outside the shard", () => {
    expect(pickEnglish(shard, "broken")).toEqual({ ipaGb: "", meanings: [], phrases: [] });
    expect(pickEnglish(shard, "cat")).toBeNull();
    expect(pickEnglish(null, "dog")).toBeNull();
  });
});
