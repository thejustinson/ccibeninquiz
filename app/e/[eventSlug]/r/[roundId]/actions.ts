"use server";

import { and, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/src/db";
import { clueState, events, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { auth } from "@/src/lib/auth";
import { blankAnswersAreCorrect, getCluePoints, getCorrectPoints, normalizeAnswer } from "@/src/lib/quiz-scoring";
import { canSubmitBeforeDeadline, getRoundDeadline } from "@/src/lib/round-timing";

const uuidSchema = z.string().uuid();
const clueDataSchema = z.object({ clues: z.array(z.string().min(1)).length(3) });
const acceptedCluesSchema = z.object({ accepted: z.array(z.string().min(1)).min(1) });

type JsonRecord = Record<string, unknown>;

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  if (value === null) return "";
  if (typeof value !== "string") redirect("/?error=invalid-response");
  return value.trim();
}

function roundUrl(eventSlug: string, roundId: string, query?: string) {
  return `/e/${eventSlug}/r/${roundId}${query ? `?${query}` : ""}`;
}

async function getPlayerProfile() {
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.userId, session.user.id))
    .limit(1);
  if (!profile) redirect("/onboarding");
  return profile;
}

async function getOpenRound(roundId: string) {
  const [round] = await db
    .select({
      id: rounds.id,
      type: rounds.type,
      status: rounds.status,
      pointsConfig: rounds.pointsConfig,
      openedAt: rounds.openedAt,
      durationSeconds: rounds.durationSeconds,
      eventSlug: events.slug,
    })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  if (!round) redirect("/?error=round-unavailable");
  if (round.status !== "open") redirect(`${roundUrl(round.eventSlug, round.id)}?error=closed`);
  return round;
}

function checkDeadline(round: Awaited<ReturnType<typeof getOpenRound>>) {
  const deadline = getRoundDeadline(round.openedAt, round.durationSeconds);
  if (!canSubmitBeforeDeadline(deadline)) redirect(`${roundUrl(round.eventSlug, round.id)}?error=expired`);
  return deadline;
}

export async function getOpenRoundTiming(roundIdValue: string) {
  await getPlayerProfile();
  const roundId = uuidSchema.safeParse(roundIdValue);
  if (!roundId.success) throw new Error("Invalid round ID.");

  const [round] = await db
    .select({
      status: rounds.status,
      openedAt: rounds.openedAt,
      durationSeconds: rounds.durationSeconds,
    })
    .from(rounds)
    .where(eq(rounds.id, roundId.data))
    .limit(1);

  if (!round || round.status !== "open") return { isOpen: false, deadline: null };
  return { isOpen: true, deadline: getRoundDeadline(round.openedAt, round.durationSeconds) };
}

export async function submitRoundAnswers(formData: FormData) {
  const profile = await getPlayerProfile();
  const roundId = formText(formData, "roundId");
  if (!uuidSchema.safeParse(roundId).success) redirect("/?error=invalid-round");

  const round = await getOpenRound(roundId);
  checkDeadline(round);
  if (round.type !== "binary" && round.type !== "choice" && round.type !== "blank") {
    redirect(`${roundUrl(round.eventSlug, round.id)}?error=wrong-form`);
  }

  const questionRows = await db
    .select({
      id: questions.id,
      data: questions.data,
      answer: questions.answer,
      position: questions.position,
    })
    .from(questions)
    .where(eq(questions.roundId, round.id))
    .orderBy(questions.position);
  if (questionRows.length === 0) redirect(`${roundUrl(round.eventSlug, round.id)}?error=no-questions`);

  const questionIds = questionRows.map((question) => question.id);
  const existing = await db
    .select({ questionId: submissions.questionId })
    .from(submissions)
    .where(and(eq(submissions.profileId, profile.id), inArray(submissions.questionId, questionIds)));
  const existingIds = new Set(existing.map((row) => row.questionId));
  const unansweredQuestions = questionRows.filter((question) => !existingIds.has(question.id));
  if (unansweredQuestions.length === 0) redirect(`${roundUrl(round.eventSlug, round.id)}?error=already-submitted`);

  const correctPoints = getCorrectPoints(round.pointsConfig);
  const submissionRows = unansweredQuestions.map((question) => {
    let response: JsonRecord;
    let isCorrect = false;

    if (round.type === "binary") {
      const value = formText(formData, `answer-${question.id}`);
      if (value && value !== "scripture" && value !== "not_scripture") {
        redirect(`${roundUrl(round.eventSlug, round.id)}?error=invalid-response`);
      }
      const expected = z.object({ value: z.enum(["scripture", "not_scripture"]) }).safeParse(question.answer);
      if (!expected.success) throw new Error(`Question ${question.id} has an invalid binary answer.`);
      response = { value: value || null };
      isCorrect = value !== "" && value === expected.data.value;
    } else if (round.type === "choice") {
      const data = z.object({
        options: z.array(z.object({ id: z.string().min(1), text: z.string() })).min(2).max(6),
      }).safeParse(question.data);
      const expected = z.object({ optionId: z.string().min(1) }).safeParse(question.answer);
      if (!data.success || !expected.success) throw new Error(`Question ${question.id} has invalid choice data.`);
      const optionId = formText(formData, `answer-${question.id}`);
      if (optionId && !data.data.options.some((option) => option.id === optionId)) {
        redirect(`${roundUrl(round.eventSlug, round.id)}?error=invalid-response`);
      }
      response = { optionId: optionId || null };
      isCorrect = optionId !== "" && optionId === expected.data.optionId;
    } else {
      const data = z.object({ blanks: z.number().int().positive() }).safeParse(question.data);
      if (!data.success) throw new Error(`Question ${question.id} has invalid blank data.`);
      const expected = z.object({
        blanks: z.array(z.array(z.string().min(1))).length(data.data.blanks),
      }).safeParse(question.answer);
      if (!expected.success) throw new Error(`Question ${question.id} has invalid accepted blank answers.`);

      const answers = Array.from({ length: data.data.blanks }, (_, index) => {
        const answer = formText(formData, `answer-${question.id}-${index + 1}`);
        if (answer.length > 500) redirect(`${roundUrl(round.eventSlug, round.id)}?error=invalid-response`);
        return answer;
      });
      response = { blanks: answers };
      isCorrect = blankAnswersAreCorrect(answers, expected.data.blanks);
    }

    return {
      profileId: profile.id,
      questionId: question.id,
      response,
      isCorrect,
      points: isCorrect ? correctPoints : 0,
    };
  });

  await db
    .insert(submissions)
    .values(submissionRows)
    .onConflictDoNothing();
  const savedRows = await db
    .select({ questionId: submissions.questionId })
    .from(submissions)
    .where(and(eq(submissions.profileId, profile.id), inArray(submissions.questionId, questionIds)));
  if (savedRows.length !== questionIds.length) {
    redirect(`${roundUrl(round.eventSlug, round.id)}?error=already-submitted`);
  }
  redirect(`${roundUrl(round.eventSlug, round.id)}?submitted=1`);
}

async function saveClueState(profileId: string, questionId: string, revealed: number, guesses: string[]) {
  await db
    .insert(clueState)
    .values({ profileId, questionId, revealed, guesses })
    .onConflictDoUpdate({
      target: [clueState.profileId, clueState.questionId],
      set: { revealed, guesses },
    });
}

export async function submitClueAction(formData: FormData) {
  const profile = await getPlayerProfile();
  const roundId = formText(formData, "roundId");
  const questionId = formText(formData, "questionId");
  const intent = z.enum(["answer", "next"]).safeParse(formText(formData, "intent"));
  const guess = formText(formData, "guess");
  if (!uuidSchema.safeParse(roundId).success || !uuidSchema.safeParse(questionId).success || !intent.success || guess.length > 500) {
    redirect("/?error=invalid-response");
  }

  const round = await getOpenRound(roundId);
  checkDeadline(round);
  if (round.type !== "clues") redirect(`${roundUrl(round.eventSlug, round.id)}?error=wrong-form`);

  const [question] = await db
    .select({ id: questions.id, data: questions.data, answer: questions.answer })
    .from(questions)
    .where(and(eq(questions.id, questionId), eq(questions.roundId, round.id)))
    .limit(1);
  if (!question) redirect(`${roundUrl(round.eventSlug, round.id)}?error=question-missing`);

  const [existing] = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(and(eq(submissions.profileId, profile.id), eq(submissions.questionId, question.id)))
    .limit(1);
  if (existing) redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);

  const clueData = clueDataSchema.safeParse(question.data);
  const acceptedAnswers = acceptedCluesSchema.safeParse(question.answer);
  const [state] = await db
    .select({ revealed: clueState.revealed, guesses: clueState.guesses })
    .from(clueState)
    .where(and(eq(clueState.profileId, profile.id), eq(clueState.questionId, question.id)))
    .limit(1);
  const revealed = state?.revealed ?? 1;
  const previousGuesses = z.array(z.string()).safeParse(state?.guesses ?? []);
  if (!clueData.success || !acceptedAnswers.success || !previousGuesses.success || revealed < 1 || revealed > 3) {
    throw new Error(`Question ${question.id} has invalid clue data or progress.`);
  }

  if (intent.data === "next") {
    if (revealed < 3) {
      await saveClueState(profile.id, question.id, revealed + 1, previousGuesses.data);
      redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
    }

    const [inserted] = await db
      .insert(submissions)
      .values({
        profileId: profile.id,
        questionId: question.id,
        response: { guess: null },
        isCorrect: false,
        points: 0,
        cluesUsed: 3,
      })
      .onConflictDoNothing()
      .returning({ id: submissions.id });
    if (!inserted) redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
    redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
  }

  if (!guess) redirect(`${roundUrl(round.eventSlug, round.id)}?error=empty-guess`);
  const correct = acceptedAnswers.data.accepted.some((answer) => normalizeAnswer(answer) === normalizeAnswer(guess));
  if (correct || revealed === 3) {
    const points = correct ? getCluePoints(round.pointsConfig, revealed) : 0;
    const [inserted] = await db
      .insert(submissions)
      .values({
        profileId: profile.id,
        questionId: question.id,
        response: { guess },
        isCorrect: correct,
        points,
        cluesUsed: revealed,
      })
      .onConflictDoNothing()
      .returning({ id: submissions.id });
    if (!inserted) redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
    redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
  }

  await saveClueState(profile.id, question.id, revealed + 1, [...previousGuesses.data, guess]);
  redirect(`${roundUrl(round.eventSlug, round.id)}?clue=updated`);
}

const timeoutAnswersSchema = z.array(z.object({
  questionId: uuidSchema,
  guess: z.string().max(500),
}));

export async function finalizeCluesAtTimeout(
  roundIdValue: string,
  answersValue: Array<{ questionId: string; guess: string }>,
) {
  const profile = await getPlayerProfile();
  const roundId = uuidSchema.safeParse(roundIdValue);
  const answers = timeoutAnswersSchema.safeParse(answersValue);
  if (!roundId.success || !answers.success) throw new Error("Invalid clue timeout submission.");

  const [round] = await db
    .select({
      id: rounds.id,
      type: rounds.type,
      status: rounds.status,
      pointsConfig: rounds.pointsConfig,
      openedAt: rounds.openedAt,
      durationSeconds: rounds.durationSeconds,
      eventSlug: events.slug,
    })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(eq(rounds.id, roundId.data))
    .limit(1);
  if (!round || round.type !== "clues" || round.durationSeconds === null) {
    throw new Error("This is not a timed clues round.");
  }
  if (round.status !== "open") return { done: true };

  const deadline = getRoundDeadline(round.openedAt, round.durationSeconds);
  if (deadline === null || Date.now() < deadline) return { done: false };

  const questionRows = await db
    .select({ id: questions.id, data: questions.data, answer: questions.answer })
    .from(questions)
    .where(eq(questions.roundId, round.id));
  if (!questionRows.length) return { done: true };

  const questionIds = questionRows.map((question) => question.id);
  const [existingRows, stateRows] = await Promise.all([
    db
      .select({ questionId: submissions.questionId })
      .from(submissions)
      .where(and(eq(submissions.profileId, profile.id), inArray(submissions.questionId, questionIds))),
    db
      .select({ questionId: clueState.questionId, revealed: clueState.revealed })
      .from(clueState)
      .where(and(eq(clueState.profileId, profile.id), inArray(clueState.questionId, questionIds))),
  ]);
  const existingIds = new Set(existingRows.map((row) => row.questionId));
  const revealedById = new Map(stateRows.map((row) => [row.questionId, row.revealed]));
  const guessById = new Map(answers.data.map((answer) => [answer.questionId, answer.guess.trim()]));

  const pendingRows = questionRows
    .filter((question) => !existingIds.has(question.id))
    .map((question) => {
      const clueData = clueDataSchema.safeParse(question.data);
      const acceptedAnswers = acceptedCluesSchema.safeParse(question.answer);
      if (!clueData.success || !acceptedAnswers.success) {
        throw new Error(`Question ${question.id} has invalid clue data.`);
      }
      const clueNumber = revealedById.get(question.id) ?? 1;
      if (clueNumber < 1 || clueNumber > 3) throw new Error(`Question ${question.id} has invalid clue progress.`);
      const guess = guessById.get(question.id) ?? "";
      const isCorrect = guess.length > 0 &&
        acceptedAnswers.data.accepted.some((answer) => normalizeAnswer(answer) === normalizeAnswer(guess));
      return {
        profileId: profile.id,
        questionId: question.id,
        response: { guess: guess || null },
        isCorrect,
        points: isCorrect ? getCluePoints(round.pointsConfig, clueNumber) : 0,
        cluesUsed: clueNumber,
      };
    });

  if (pendingRows.length) {
    await db.insert(submissions).values(pendingRows).onConflictDoNothing();
  }
  return { done: true };
}
