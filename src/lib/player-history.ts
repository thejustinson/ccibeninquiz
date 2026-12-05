type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function choiceOptions(value: unknown) {
  const options = record(value).options;
  if (!Array.isArray(options)) return [];
  return options.filter((option): option is { id: string; text: string } =>
    Boolean(option && typeof option === "object" && "id" in option && "text" in option) &&
    typeof option.id === "string" && typeof option.text === "string"
  );
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function getBlankPromptAnswers(answerValue: unknown) {
  const blanks = record(answerValue).blanks;
  if (!Array.isArray(blanks)) return [];
  return blanks.map((value) => stringList(value).find((answer) => answer.trim()) ?? "");
}

export function formatPlayerAnswer(type: string, responseValue: unknown, dataValue: unknown) {
  const response = record(responseValue);
  if (type === "binary") {
    if (response.value === "scripture") return "Scripture";
    if (response.value === "not_scripture") return "Not scripture";
  }
  if (type === "choice") {
    return choiceOptions(dataValue).find((option) => option.id === response.optionId)?.text ?? "No answer";
  }
  if (type === "blank") {
    const answers = stringList(response.blanks).map((answer) => answer.trim()).filter(Boolean);
    return answers.length ? answers.join(" · ") : "No answer";
  }
  if (type === "clues" && typeof response.guess === "string" && response.guess.trim()) {
    return response.guess.trim();
  }
  return "No answer";
}

export function formatCorrectAnswer(type: string, answerValue: unknown, dataValue: unknown) {
  const answer = record(answerValue);
  if (type === "binary") {
    if (answer.value === "scripture") return "Scripture";
    if (answer.value === "not_scripture") return "Not scripture";
  }
  if (type === "choice") {
    return choiceOptions(dataValue).find((option) => option.id === answer.optionId)?.text ?? "Unavailable";
  }
  if (type === "blank") {
    const blanks = Array.isArray(answer.blanks) ? answer.blanks : [];
    return blanks.map((value) => stringList(value).join(" / ")).join(" · ") || "Unavailable";
  }
  if (type === "clues") return stringList(answer.accepted).join(" / ") || "Unavailable";
  return "Unavailable";
}
