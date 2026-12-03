export function normalizeAnswer(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ");
}

export function blankAnswersAreCorrect(response: string[], accepted: string[][]) {
  return response.length > 0 &&
    response.length === accepted.length &&
    response.every((value, index) => {
      const normalized = normalizeAnswer(value);
      return normalized.length > 0 && accepted[index].some((answer) => normalizeAnswer(answer) === normalized);
    });
}

export function getCorrectPoints(config: unknown) {
  const record = config && typeof config === "object" && !Array.isArray(config)
    ? config as Record<string, unknown>
    : {};
  const points = record.correct;
  if (typeof points !== "number" || !Number.isInteger(points) || points < 0) {
    throw new Error("Round scoring configuration must include non-negative integer correct points.");
  }
  return points;
}

export function getCluePoints(config: unknown, clueNumber: number) {
  const record = config && typeof config === "object" && !Array.isArray(config)
    ? config as Record<string, unknown>
    : {};
  const clues = record.clues;
  if (
    !Array.isArray(clues) ||
    clues.length !== 3 ||
    clues.some((points) => typeof points !== "number" || !Number.isInteger(points) || points < 0) ||
    !Number.isInteger(clueNumber) ||
    clueNumber < 1 ||
    clueNumber > clues.length
  ) {
    throw new Error("Clue rounds require three valid point values and a clue number from 1 to 3.");
  }
  const points = clues[clueNumber - 1];
  if (typeof points !== "number") throw new Error("Clue point value is invalid.");
  return points;
}
