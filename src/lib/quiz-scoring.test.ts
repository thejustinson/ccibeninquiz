import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blankAnswersAreCorrect, getCluePoints, normalizeAnswer } from "./quiz-scoring";
import { formatCorrectAnswer, formatPlayerAnswer, getBlankPromptAnswers } from "./player-history";
import { canSubmitBeforeDeadline, getRemainingSeconds } from "./round-timing";

describe("quiz scoring", () => {
  it("normalizes Unicode, punctuation, and repeated whitespace", () => {
    assert.equal(normalizeAnswer("  Ｃafé,   JOY! "), "café joy");
  });

  it("scores a blank question only when every blank is accepted", () => {
    const accepted = [["the"], ["beginning", "start"]];
    assert.equal(blankAnswersAreCorrect(["THE!", "Start"], accepted), true);
    assert.equal(blankAnswersAreCorrect(["the", ""], accepted), false);
    assert.equal(blankAnswersAreCorrect(["the"], accepted), false);
  });

  it("uses the point value for the clue where the answer was found", () => {
    assert.equal(getCluePoints({ clues: [15, 10, 5] }, 1), 15);
    assert.equal(getCluePoints({ clues: [15, 10, 5] }, 3), 5);
    assert.throws(() => getCluePoints({ clues: [15, 10] }, 2));
  });
});

describe("round timing", () => {
  it("counts down to the shared deadline and allows a short submission grace period", () => {
    const deadline = 100_000;
    assert.equal(getRemainingSeconds(deadline, 98_500), 2);
    assert.equal(getRemainingSeconds(deadline, 100_000), 0);
    assert.equal(canSubmitBeforeDeadline(deadline, 109_999), true);
    assert.equal(canSubmitBeforeDeadline(deadline, 110_001), false);
  });
});

describe("player answer history", () => {
  it("formats submitted choice and blank answers", () => {
    assert.equal(
      formatPlayerAnswer("choice", { optionId: "b" }, { options: [{ id: "a", text: "First" }, { id: "b", text: "Second" }] }),
      "Second",
    );
    assert.equal(formatPlayerAnswer("blank", { blanks: ["beginning", "earth"] }, { blanks: 2 }), "beginning · earth");
  });

  it("formats correct answers for review", () => {
    assert.equal(formatCorrectAnswer("binary", { value: "not_scripture" }, {}), "Not scripture");
    assert.equal(formatCorrectAnswer("clues", { accepted: ["Moses", "Moshe"] }, {}), "Moses / Moshe");
  });

  it("uses the first accepted answer for each filled blank", () => {
    assert.deepEqual(getBlankPromptAnswers({ blanks: [["ceasing", "stopping"], ["praying"]] }), ["ceasing", "praying"]);
    assert.deepEqual(getBlankPromptAnswers({}), []);
  });
});
