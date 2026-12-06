import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { ArrowLeft, ArrowUp, ArrowDown, Check, Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { db } from "@/src/db";
import { events, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { requireHost } from "@/src/lib/host-access";
import { addQuestion, deleteQuestion, moveQuestion, replayRound, updateQuestion, updateRoundDetails } from "../../actions";
import { ConfirmDeleteButton, HostFeedback } from "../../components";

export const instant = false;

type JsonRecord = Record<string, unknown>;
const roundDurations = Array.from({ length: 61 }, (_, minute) => minute);
const roundTypes = [
  ["binary", "Scripture or Not"],
  ["choice", "Multiple choice"],
  ["blank", "Missing Word"],
  ["clues", "Who Am I? · clues"],
  ["manual", "Five in Five · manual"],
] as const;

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function choiceOptions(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((option): option is { id: string; text: string } =>
    Boolean(option && typeof option === "object" && "id" in option && "text" in option) &&
    typeof option.id === "string" && typeof option.text === "string"
  );
}

function answerLabel(type: string, dataValue: unknown, answerValue: unknown) {
  const answer = record(answerValue);
  if (type === "binary") return answer.value === "scripture" ? "Scripture" : answer.value === "not_scripture" ? "Not scripture" : "Not set";
  if (type === "choice") {
    const optionId = answer.optionId;
    return choiceOptions(record(dataValue).options).find((option) => option.id === optionId)?.text ?? "Not set";
  }
  if (type === "blank") return Array.isArray(answer.blanks) ? answer.blanks.map((items) => Array.isArray(items) ? items.join(" / ") : "").join(" · ") : "Not set";
  if (type === "clues") return Array.isArray(answer.accepted) ? answer.accepted.join(" / ") : "Not set";
  return "Scored manually";
}

function stringItems(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function QuestionFields({
  type,
  question,
  answersLocked = false,
}: {
  type: string;
  question?: typeof questions.$inferSelect;
  answersLocked?: boolean;
}) {
  const questionData = record(question?.data);
  const questionAnswer = record(question?.answer);
  const options = choiceOptions(questionData.options);
  const correctOptionIndex = options.findIndex((option) => option.id === questionAnswer.optionId);
  const clues = stringItems(questionData.clues);
  const acceptedClues = stringItems(questionAnswer.accepted);
  const blankAnswers = Array.isArray(questionAnswer.blanks)
    ? questionAnswer.blanks.map((answers) => stringItems(answers).join(", ")).join("\n")
    : "";

  return (
    <>
      <label>
        {type === "binary" ? "Statement" : type === "manual" ? "Prompt for the host" : "Question prompt"}
        <textarea name="prompt" defaultValue={question?.prompt} placeholder={type === "blank" ? "Include each blank as {{1}}, {{2}}, and so on." : "Write the question prompt."} rows={3} minLength={3} maxLength={2000} required />
        {type === "blank" && <small>Use numbered markers in order. {"Example: In the beginning {{1}} created the {{2}}."}</small>}
      </label>

      {type === "binary" && (
        <label>
          Correct answer
          <select name="correctValue" defaultValue={typeof questionAnswer.value === "string" ? questionAnswer.value : "scripture"} disabled={answersLocked}>
            <option value="scripture">Scripture</option>
            <option value="not_scripture">Not scripture</option>
          </select>
        </label>
      )}

      {type === "choice" && (
        <>
          <label>
            Answer options <span className="host-optional">one per line · 2–6</span>
            <textarea name="options" defaultValue={options.map((option) => option.text).join("\n")} placeholder={"Option one\nOption two\nOption three"} rows={4} required disabled={answersLocked} />
          </label>
          <label>
            Correct option number
            <input name="correctOption" type="number" min={1} max={6} defaultValue={correctOptionIndex >= 0 ? correctOptionIndex + 1 : 1} required disabled={answersLocked} />
            <small>Options are numbered in the order entered above.</small>
          </label>
          {!question && <label className="host-checkbox-label"><input type="checkbox" name="quickAdd" value="1" defaultChecked /> Keep quick-add form open</label>}
        </>
      )}

      {type === "blank" && (
        <label>
          Accepted answers <span className="host-optional">one line per blank, alternatives comma-separated</span>
          <textarea name="acceptedAnswers" defaultValue={blankAnswers} placeholder={"first answer, alternative\nsecond answer"} rows={3} required disabled={answersLocked} />
        </label>
      )}

      {type === "clues" && (
        <>
          <label>Clue 1<input name="clue1" defaultValue={clues[0]} maxLength={500} required disabled={answersLocked} /></label>
          <label>Clue 2<input name="clue2" defaultValue={clues[1]} maxLength={500} required disabled={answersLocked} /></label>
          <label>Clue 3<input name="clue3" defaultValue={clues[2]} maxLength={500} required disabled={answersLocked} /></label>
          <label>
            Accepted answers <span className="host-optional">comma-separated</span>
            <input name="acceptedAnswers" defaultValue={acceptedClues.join(", ")} placeholder="accepted answer, alternative" required disabled={answersLocked} />
          </label>
        </>
      )}

      {type !== "manual" && (
        <label>
          Reference or note <span className="host-optional">optional · shown after the round closes</span>
          <input name="note" defaultValue={question?.note ?? ""} maxLength={500} placeholder="For example, a Bible reference or explanation." />
        </label>
      )}
    </>
  );
}

export default async function HostRoundPage({
  params,
  searchParams,
}: {
  params: Promise<{ roundId: string }>;
  searchParams: Promise<{ error?: string; saved?: string; quick?: string }>;
}) {
  await connection();
  await requireHost();
  const [{ roundId }, query] = await Promise.all([params, searchParams]);
  const [recordRow] = await db
    .select({ round: rounds, quiz: quizzes, event: events })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  if (!recordRow) notFound();
  const { round, quiz, event } = recordRow;
  const questionRows = await db
    .select()
    .from(questions)
    .where(eq(questions.roundId, round.id))
    .orderBy(asc(questions.position));
  const questionIds = questionRows.map((question) => question.id);
  const submittedRows = questionIds.length
    ? await db.select({ questionId: submissions.questionId }).from(submissions).where(inArray(submissions.questionId, questionIds))
    : [];
  const submissionCounts = new Map<string, number>();
  for (const submission of submittedRows) submissionCounts.set(submission.questionId, (submissionCounts.get(submission.questionId) ?? 0) + 1);
  const typeLabel = {
    binary: "Scripture or Not",
    choice: "Multiple choice",
    blank: "Missing Word",
    clues: "Who Am I? · clues",
    manual: "Five in Five · manual",
  }[round.type];

  return (
    <div className="host-page host-round-page">
      <Link className="host-back-link-inline" href={`/host/e/${event.slug}`}><ArrowLeft size={16} /> {event.title}</Link>
      <header className="host-page-heading">
        <p className="host-eyebrow">{quiz.title} · ROUND EDITOR</p>
        <div className="host-title-row">
          <div><h1>{round.title}</h1><p>{typeLabel}</p></div>
          <span className={`host-status round-${round.status}`}>{round.status}</span>
        </div>
        {questionRows.length > 0 && (
          <div className="host-heading-actions">
            <form action={replayRound}>
              <input type="hidden" name="roundId" value={round.id} />
              <button className="host-button secondary" type="submit"><Copy size={15} /> Replay round</button>
            </form>
          </div>
        )}
      </header>

      <HostFeedback error={query.error} saved={query.saved} />

      <section className="host-panel">
        <div className="host-panel-heading"><div><p className="host-eyebrow">ROUND SETUP</p><h2>Details & scoring</h2></div></div>
        <form className="host-form host-round-details" action={updateRoundDetails}>
          <input type="hidden" name="roundId" value={round.id} />
          <label>Round title<input name="title" defaultValue={round.title} minLength={2} maxLength={120} required /></label>
          <label>Player instructions<textarea name="intro" defaultValue={round.intro ?? ""} maxLength={500} rows={3} /></label>
          <label>
            Round time limit
            <select name="durationMinutes" defaultValue={String(round.durationSeconds ? round.durationSeconds / 60 : 0)}>
              {roundDurations.map((minutes) => (
                <option value={minutes} key={minutes}>{minutes === 0 ? "No timer" : `${minutes} ${minutes === 1 ? "minute" : "minutes"}`}</option>
              ))}
            </select>
            <small>
              {round.status === "draft"
                ? "The shared countdown begins when you open the round."
                : round.status === "open"
                  ? "Changes update the current deadline, measured from when the round opened."
                  : "This limit will apply when you reopen the round."}
            </small>
          </label>
          {round.status === "draft" && questionRows.length === 0 ? (
            <label>
              Round type
              <select name="type" defaultValue={round.type}>
                {roundTypes.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
              <small>Changing the type resets this round&apos;s scoring configuration.</small>
            </label>
          ) : (
            <>
              <input type="hidden" name="type" value={round.type} />
              <div className="host-readonly-field">
                <span>Round type</span>
                <strong>{typeLabel}</strong>
                <small>
                  {round.status !== "draft"
                    ? "Round type can only be changed while this round is in Draft."
                    : "Delete all questions before changing the round type; each type has a different answer format."}
                </small>
              </div>
            </>
          )}
          <div className="host-readonly-field"><span>Points configuration</span><code>{JSON.stringify(round.pointsConfig)}</code></div>
          <button className="host-button primary" type="submit"><Check size={17} /> Save details</button>
        </form>
      </section>

      <section className="host-panel host-question-panel">
        <div className="host-panel-heading">
          <div><p className="host-eyebrow">QUESTION EDITOR</p><h2>Questions <span>{questionRows.length}</span></h2></div>
        </div>
        {questionRows.length ? (
          <div className="host-question-list">
            {questionRows.map((question, index) => {
              const answer = answerLabel(round.type, question.data, question.answer);
              const submissionCount = submissionCounts.get(question.id) ?? 0;
              const answersLocked = round.status !== "draft" || submissionCount > 0;
              return (
                <article className="host-question-card" key={question.id}>
                  <header className="host-question-header">
                    <span className="host-question-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="host-question-submissions">{submissionCount} submissions</span>
                    {round.status === "draft" && (
                      <div className="host-question-controls">
                        <form action={moveQuestion}><input type="hidden" name="questionId" value={question.id} /><input type="hidden" name="direction" value="up" /><button type="submit" disabled={index === 0} aria-label={`Move question ${index + 1} up`}><ArrowUp size={16} /></button></form>
                        <form action={moveQuestion}><input type="hidden" name="questionId" value={question.id} /><input type="hidden" name="direction" value="down" /><button type="submit" disabled={index === questionRows.length - 1} aria-label={`Move question ${index + 1} down`}><ArrowDown size={16} /></button></form>
                        {submissionCount === 0 && (
                          <form action={deleteQuestion}>
                            <input type="hidden" name="questionId" value={question.id} />
                            <ConfirmDeleteButton
                              className="host-delete-button host-question-delete"
                              message={`Permanently delete question ${index + 1}? This cannot be undone.`}
                            >
                              <Trash2 size={16} /><span className="sr-only">Delete question {index + 1}</span>
                            </ConfirmDeleteButton>
                          </form>
                        )}
                      </div>
                    )}
                  </header>
                  <p className="host-question-prompt">{question.prompt}</p>
                  {round.type === "choice" && (
                    <ol className="host-option-preview">
                      {choiceOptions(record(question.data).options).map((option) => (
                        <li className={record(question.answer).optionId === option.id ? "correct" : ""} key={option.id}>
                          {option.text}{record(question.answer).optionId === option.id && <Check size={14} />}
                        </li>
                      ))}
                    </ol>
                  )}
                  <p className="host-answer-preview"><strong>Correct answer:</strong> {answer}</p>
                  {question.note && <p className="host-question-note">{question.note}</p>}
                  <details className="host-edit-question">
                    <summary><Pencil size={15} /> Edit question</summary>
                    <form className="host-form host-question-form" action={updateQuestion}>
                      <input type="hidden" name="questionId" value={question.id} />
                      <QuestionFields type={round.type} question={question} answersLocked={answersLocked} />
                      {answersLocked && <p className="host-locked-note">Answer details are locked after the round opens or a player submits. You can still update the prompt and note.</p>}
                      <button className="host-button primary" type="submit"><Check size={17} /> Save question</button>
                    </form>
                  </details>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="host-quiet-empty">No questions yet. Add the first question below.</div>
        )}

        {round.status === "draft" ? (
          <details className="host-add-question" open={query.quick === "1"}>
            <summary><Plus size={17} /> Add a {round.type === "choice" ? "question" : typeLabel.toLowerCase()}</summary>
            <form className="host-form host-question-form" action={addQuestion}>
              <input type="hidden" name="roundId" value={round.id} />
              <input type="hidden" name="type" value={round.type} />
              <QuestionFields type={round.type} />
              <button className="host-button primary" type="submit"><Plus size={17} /> Add question</button>
            </form>
          </details>
        ) : (
          <p className="host-locked-note">Questions are locked while this round is {round.status}.</p>
        )}
      </section>
    </div>
  );
}
