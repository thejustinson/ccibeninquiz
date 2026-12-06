"use server";

import { randomUUID } from "node:crypto";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/src/db";
import { eventBonusPoints, events, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { requireHost } from "@/src/lib/host-access";

const eventSchema = z.object({
  title: z.string().trim().min(3).max(120),
  slug: z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

const titleSchema = z.string().trim().min(2).max(120);
const eventSlugSchema = z.string().trim().min(3).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const roundTypeSchema = z.enum(["binary", "choice", "blank", "clues", "manual"]);
const durationMinutesSchema = z.coerce.number().int().min(0).max(60);
type RoundType = z.infer<typeof roundTypeSchema>;

function formText(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function parseQuestionContent(type: RoundType, formData: FormData, roundId: string) {
  const prompt = formText(formData, "prompt");
  const note = formText(formData, "note");
  if (prompt.length < 3 || prompt.length > 2000 || note.length > 500) {
    redirect(`/host/r/${roundId}?error=invalid-question`);
  }

  let data: Record<string, unknown> = {};
  let answer: Record<string, unknown> | null = null;

  if (type === "binary") {
    const value = z.enum(["scripture", "not_scripture"]).safeParse(formText(formData, "correctValue"));
    if (!value.success) redirect(`/host/r/${roundId}?error=invalid-question`);
    answer = { value: value.data };
  } else if (type === "choice") {
    const optionLines = formText(formData, "options").split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
    const correctNumber = Number(formText(formData, "correctOption"));
    if (optionLines.length < 2 || optionLines.length > 6 || !Number.isInteger(correctNumber) || correctNumber < 1 || correctNumber > optionLines.length) {
      redirect(`/host/r/${roundId}?error=invalid-options`);
    }
    const options = optionLines.map((text, index) => ({ id: String.fromCharCode(97 + index), text }));
    data = { options };
    answer = { optionId: options[correctNumber - 1].id };
  } else if (type === "blank") {
    const markers = Array.from(prompt.matchAll(/\{\{(\d+)\}\}/g), (match) => Number(match[1]));
    const blankCount = markers.length ? Math.max(...markers) : 0;
    const isSequential = blankCount > 0 && markers.length === blankCount && markers.every((marker, index) => marker === index + 1);
    const answersByBlank = formText(formData, "acceptedAnswers")
      .split(/\r?\n/)
      .map((line) => line.split(",").map((value) => value.trim().toLowerCase()).filter(Boolean));
    if (!isSequential || answersByBlank.length !== blankCount || answersByBlank.some((answers) => answers.length === 0)) {
      redirect(`/host/r/${roundId}?error=invalid-blanks`);
    }
    data = { blanks: blankCount };
    answer = { blanks: answersByBlank };
  } else if (type === "clues") {
    const clues = [1, 2, 3].map((number) => formText(formData, `clue${number}`));
    const accepted = formText(formData, "acceptedAnswers").split(",").map((value) => value.trim().toLowerCase()).filter(Boolean);
    if (clues.some((clue) => clue.length < 3 || clue.length > 500) || accepted.length === 0) {
      redirect(`/host/r/${roundId}?error=invalid-clues`);
    }
    data = { clues };
    answer = { accepted };
  }

  return { prompt, note: note || null, data, answer };
}

function slugify(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function defaultPointsConfig(type: RoundType) {
  if (type === "clues") return { clues: [15, 10, 5] };
  if (type === "manual") return { max: 25, step: 5 };
  return { correct: 10 };
}

async function getEventSlugForRound(roundId: string) {
  const [row] = await db
    .select({ slug: events.slug })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  return row?.slug;
}

export async function createEvent(formData: FormData) {
  await requireHost();
  const title = formText(formData, "title");
  const slugInput = formText(formData, "slug");
  const slug = slugInput ? slugify(slugInput) : slugify(title);
  const parsed = eventSchema.safeParse({ title, slug });
  if (!parsed.success) redirect("/host?error=invalid-event");

  const [event] = await db
    .insert(events)
    .values({ title: parsed.data.title, slug: parsed.data.slug })
    .onConflictDoNothing()
    .returning({ slug: events.slug });

  if (!event) redirect("/host?error=slug-taken");
  redirect(`/host/e/${event.slug}`);
}

export async function awardEventPoints(formData: FormData) {
  await requireHost();
  const eventSlug = eventSlugSchema.safeParse(formText(formData, "eventSlug"));
  const profileId = formText(formData, "profileId");
  const points = z.coerce.number().int().min(1).max(1000).safeParse(formText(formData, "points"));
  const reason = formText(formData, "reason");
  const search = formText(formData, "search").slice(0, 100);
  const page = z.coerce.number().int().min(1).safeParse(formText(formData, "page"));
  if (!eventSlug.success || !z.string().uuid().safeParse(profileId).success || !points.success || reason.length < 3 || reason.length > 160) {
    redirect("/host?error=invalid-event-points");
  }

  const [event, profile] = await Promise.all([
    db.select({ id: events.id }).from(events).where(eq(events.slug, eventSlug.data)).limit(1),
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, profileId)).limit(1),
  ]);
  if (!event[0]) redirect("/host?error=event-missing");
  if (!profile[0]) redirect(`/host/e/${eventSlug.data}/players?error=player-missing`);

  await db.insert(eventBonusPoints).values({
    eventId: event[0].id,
    profileId: profile[0].id,
    points: points.data,
    reason,
  });

  const query = new URLSearchParams();
  if (search) query.set("search", search);
  if (page.success && page.data > 1) query.set("page", String(page.data));
  query.set("saved", "points-added");
  redirect(`/host/e/${eventSlug.data}/players?${query.toString()}`);
}

export async function updateEventDetails(formData: FormData) {
  await requireHost();
  const eventId = formText(formData, "eventId");
  if (!z.string().uuid().safeParse(eventId).success) redirect("/host?error=invalid-event");

  const [current] = await db.select({ id: events.id, slug: events.slug }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!current) redirect("/host?error=event-missing");

  const title = formText(formData, "title");
  const slug = slugify(formText(formData, "slug"));
  const parsed = eventSchema.safeParse({ title, slug });
  if (!parsed.success) redirect(`/host/e/${current.slug}?edit=1&error=invalid-event`);

  const [conflictingEvent] = await db
    .select({ id: events.id })
    .from(events)
    .where(eq(events.slug, parsed.data.slug))
    .limit(1);
  if (conflictingEvent && conflictingEvent.id !== current.id) {
    redirect(`/host/e/${current.slug}?edit=1&error=event-slug-taken`);
  }

  const [updated] = await db
    .update(events)
    .set({ title: parsed.data.title, slug: parsed.data.slug })
    .where(eq(events.id, current.id))
    .returning({ slug: events.slug });
  if (!updated) redirect("/host?error=event-missing");
  redirect(`/host/e/${updated.slug}?saved=event-updated`);
}

export async function changeEventStatus(formData: FormData) {
  await requireHost();
  const eventId = formText(formData, "eventId");
  const status = z.enum(["active", "ended"]).safeParse(formText(formData, "status"));
  if (!z.string().uuid().safeParse(eventId).success || !status.success) redirect("/host?error=invalid-event");

  const [event] = await db.select({ slug: events.slug }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) redirect("/host?error=event-missing");
  await db.update(events).set({ status: status.data }).where(eq(events.id, eventId));
  redirect(`/host/e/${event.slug}`);
}

export async function deleteEvent(formData: FormData) {
  await requireHost();
  const eventId = formText(formData, "eventId");
  if (!z.string().uuid().safeParse(eventId).success || formText(formData, "confirmation") !== "DELETE") {
    redirect("/host?error=delete-not-confirmed");
  }

  const [event] = await db.select({ id: events.id }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) redirect("/host?error=event-missing");
  await db.delete(events).where(eq(events.id, event.id));
  redirect("/host?saved=event-deleted");
}

export async function createQuiz(formData: FormData) {
  await requireHost();
  const eventId = formText(formData, "eventId");
  const title = titleSchema.safeParse(formText(formData, "title"));
  if (!title.success || !z.string().uuid().safeParse(eventId).success) redirect("/host?error=invalid-quiz");

  const [event] = await db.select({ id: events.id, slug: events.slug }).from(events).where(eq(events.id, eventId)).limit(1);
  if (!event) redirect("/host?error=event-missing");

  const [lastQuiz] = await db
    .select({ position: quizzes.position })
    .from(quizzes)
    .where(eq(quizzes.eventId, event.id))
    .orderBy(desc(quizzes.position))
    .limit(1);

  await db.insert(quizzes).values({
    eventId: event.id,
    title: title.data,
    position: (lastQuiz?.position ?? -1) + 1,
  });
  redirect(`/host/e/${event.slug}`);
}

export async function deleteQuiz(formData: FormData) {
  await requireHost();
  const quizId = formText(formData, "quizId");
  if (!z.string().uuid().safeParse(quizId).success || formText(formData, "confirmation") !== "DELETE") {
    redirect("/host?error=delete-not-confirmed");
  }

  const [quiz] = await db
    .select({ id: quizzes.id, eventSlug: events.slug })
    .from(quizzes)
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(eq(quizzes.id, quizId))
    .limit(1);
  if (!quiz) redirect("/host?error=quiz-missing");
  await db.delete(quizzes).where(eq(quizzes.id, quiz.id));
  redirect(`/host/e/${quiz.eventSlug}?saved=quiz-deleted`);
}

export async function createRound(formData: FormData) {
  await requireHost();
  const quizId = formText(formData, "quizId");
  const title = titleSchema.safeParse(formText(formData, "title"));
  const type = roundTypeSchema.safeParse(formText(formData, "type"));
  const durationMinutes = durationMinutesSchema.safeParse(formText(formData, "durationMinutes") || "5");
  const intro = formText(formData, "intro");

  if (!title.success || !type.success || !durationMinutes.success || !z.string().uuid().safeParse(quizId).success || intro.length > 500) {
    redirect("/host?error=invalid-round");
  }

  const [quiz] = await db
    .select({ id: quizzes.id, eventId: quizzes.eventId })
    .from(quizzes)
    .where(eq(quizzes.id, quizId))
    .limit(1);
  if (!quiz) redirect("/host?error=quiz-missing");

  const [lastRound] = await db
    .select({ position: rounds.position })
    .from(rounds)
    .where(eq(rounds.quizId, quiz.id))
    .orderBy(desc(rounds.position))
    .limit(1);

  const [created] = await db
    .insert(rounds)
    .values({
      quizId: quiz.id,
      position: (lastRound?.position ?? -1) + 1,
      title: title.data,
      intro: intro || null,
      type: type.data,
      pointsConfig: defaultPointsConfig(type.data),
      durationSeconds: durationMinutes.data === 0 ? null : durationMinutes.data * 60,
    })
    .returning({ id: rounds.id });

  redirect(`/host/r/${created.id}`);
}

export async function replayRound(formData: FormData) {
  await requireHost();
  const roundId = formText(formData, "roundId");
  if (!z.string().uuid().safeParse(roundId).success) redirect("/host?error=invalid-round");

  const [source] = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!source) redirect("/host?error=round-missing");

  const sourceQuestions = await db
    .select({
      position: questions.position,
      prompt: questions.prompt,
      data: questions.data,
      answer: questions.answer,
      note: questions.note,
    })
    .from(questions)
    .where(eq(questions.roundId, source.id))
    .orderBy(asc(questions.position));
  if (sourceQuestions.length === 0) redirect(`/host/r/${source.id}?error=round-empty`);

  const [lastRound] = await db
    .select({ position: rounds.position })
    .from(rounds)
    .where(eq(rounds.quizId, source.quizId))
    .orderBy(desc(rounds.position))
    .limit(1);
  const replayId = randomUUID();

  await db.batch([
    db.insert(rounds).values({
      id: replayId,
      quizId: source.quizId,
      position: (lastRound?.position ?? -1) + 1,
      type: source.type,
      title: source.title,
      intro: source.intro,
      status: "draft",
      pointsConfig: source.pointsConfig,
      durationSeconds: null,
      openedAt: null,
      closedAt: null,
    }),
    db.insert(questions).values(sourceQuestions.map((question) => ({
      ...question,
      roundId: replayId,
    }))),
  ]);

  redirect(`/host/r/${replayId}?saved=round-replayed`);
}

export async function deleteRound(formData: FormData) {
  await requireHost();
  const roundId = formText(formData, "roundId");
  if (!z.string().uuid().safeParse(roundId).success || formText(formData, "confirmation") !== "DELETE") {
    redirect("/host?error=delete-not-confirmed");
  }

  const [round] = await db
    .select({ id: rounds.id, eventId: quizzes.eventId })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .where(eq(rounds.id, roundId))
    .limit(1);
  if (!round) redirect("/host?error=round-missing");

  const [event] = await db.select({ slug: events.slug }).from(events).where(eq(events.id, round.eventId)).limit(1);
  if (!event) redirect("/host?error=event-missing");
  await db.delete(rounds).where(eq(rounds.id, round.id));
  redirect(`/host/e/${event.slug}?saved=round-deleted`);
}

export async function updateRoundDetails(formData: FormData) {
  await requireHost();
  const roundId = formText(formData, "roundId");
  const title = titleSchema.safeParse(formText(formData, "title"));
  const intro = formText(formData, "intro");
  const durationMinutes = durationMinutesSchema.safeParse(formText(formData, "durationMinutes"));
  const type = roundTypeSchema.safeParse(formText(formData, "type"));
  if (!z.string().uuid().safeParse(roundId).success || !title.success || intro.length > 500) {
    redirect("/host?error=invalid-round");
  }
  if (!durationMinutes.success) redirect(`/host/r/${roundId}?error=invalid-duration`);
  if (!type.success) redirect(`/host/r/${roundId}?error=invalid-round-type`);

  const eventSlug = await getEventSlugForRound(roundId);
  if (!eventSlug) redirect("/host?error=round-missing");

  const [round] = await db
    .select({ type: rounds.type, status: rounds.status })
    .from(rounds)
    .where(eq(rounds.id, roundId))
    .limit(1);
  if (!round) redirect("/host?error=round-missing");

  const typeChanged = round.type !== type.data;
  const updates: {
    title: string;
    intro: string | null;
    durationSeconds: number | null;
    type?: RoundType;
    pointsConfig?: ReturnType<typeof defaultPointsConfig>;
  } = {
    title: title.data,
    intro: intro || null,
    durationSeconds: durationMinutes.data === 0 ? null : durationMinutes.data * 60,
  };
  if (typeChanged) {
    if (round.status !== "draft") redirect(`/host/r/${roundId}?error=round-type-locked`);
    const [question] = await db
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.roundId, roundId))
      .limit(1);
    if (question) redirect(`/host/r/${roundId}?error=round-has-questions`);
    updates.type = type.data;
    updates.pointsConfig = defaultPointsConfig(type.data);
  }

  await db.update(rounds).set(updates).where(eq(rounds.id, roundId));
  redirect(`/host/r/${roundId}?saved=details`);
}

export async function updateRoundStatus(formData: FormData) {
  await requireHost();
  const roundId = formText(formData, "roundId");
  const nextStatus = z.enum(["draft", "open", "closed"]).safeParse(formText(formData, "status"));
  if (!z.string().uuid().safeParse(roundId).success || !nextStatus.success) redirect("/host?error=invalid-status");

  const [round] = await db
    .select({ id: rounds.id, status: rounds.status, type: rounds.type })
    .from(rounds)
    .where(eq(rounds.id, roundId))
    .limit(1);
  const eventSlug = await getEventSlugForRound(roundId);
  if (!round || !eventSlug) redirect("/host?error=round-missing");

  const target = nextStatus.data;
  const allowed =
    (round.status === "draft" && target === "open") ||
    (round.status === "open" && (target === "closed" || target === "draft")) ||
    (round.status === "closed" && target === "open");
  if (!allowed) redirect(`/host/e/${eventSlug}?error=invalid-transition`);

  if (target === "open" && round.type !== "manual") {
    const [question] = await db.select({ id: questions.id }).from(questions).where(eq(questions.roundId, round.id)).limit(1);
    if (!question) redirect(`/host/e/${eventSlug}?error=round-needs-question`);
  }

  if (target === "draft") {
    const [submission] = await db
      .select({ id: submissions.id })
      .from(submissions)
      .innerJoin(questions, eq(submissions.questionId, questions.id))
      .where(eq(questions.roundId, round.id))
      .limit(1);
    if (submission) redirect(`/host/e/${eventSlug}?error=round-has-submissions`);
  }

  const now = new Date();
  await db
    .update(rounds)
    .set({
      status: target,
      openedAt: target === "open" ? now : target === "draft" ? null : undefined,
      closedAt: target === "closed" ? now : null,
    })
    .where(eq(rounds.id, round.id));
  redirect(`/host/e/${eventSlug}`);
}

export async function addQuestion(formData: FormData) {
  await requireHost();
  const roundId = formText(formData, "roundId");
  const type = roundTypeSchema.safeParse(formText(formData, "type"));
  if (!z.string().uuid().safeParse(roundId).success || !type.success) {
    redirect(`/host/r/${roundId}?error=invalid-question`);
  }

  const [round] = await db.select().from(rounds).where(eq(rounds.id, roundId)).limit(1);
  if (!round) redirect("/host?error=round-missing");
  if (round.status !== "draft" || round.type !== type.data) redirect(`/host/r/${roundId}?error=question-locked`);

  const questionContent = parseQuestionContent(type.data, formData, roundId);

  const [lastQuestion] = await db
    .select({ position: questions.position })
    .from(questions)
    .where(eq(questions.roundId, roundId))
    .orderBy(desc(questions.position))
    .limit(1);

  await db.insert(questions).values({
    roundId,
    position: (lastQuestion?.position ?? -1) + 1,
    ...questionContent,
  });
  redirect(`/host/r/${roundId}?saved=question${type.data === "choice" && formText(formData, "quickAdd") === "1" ? "&quick=1" : ""}`);
}

export async function updateQuestion(formData: FormData) {
  await requireHost();
  const questionId = formText(formData, "questionId");
  if (!z.string().uuid().safeParse(questionId).success) redirect("/host?error=invalid-question");

  const [current] = await db
    .select({
      id: questions.id,
      roundId: questions.roundId,
      note: questions.note,
      type: rounds.type,
      status: rounds.status,
    })
    .from(questions)
    .innerJoin(rounds, eq(questions.roundId, rounds.id))
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!current) redirect("/host?error=question-missing");

  const prompt = formText(formData, "prompt");
  const note = formText(formData, "note");
  if (prompt.length < 3 || prompt.length > 2000 || note.length > 500) {
    redirect(`/host/r/${current.roundId}?error=invalid-question`);
  }

  const [submission] = await db
    .select({ id: submissions.id })
    .from(submissions)
    .where(eq(submissions.questionId, current.id))
    .limit(1);
  const canEditAnswers = current.status === "draft" && !submission;

  if (canEditAnswers) {
    const questionContent = parseQuestionContent(current.type, formData, current.roundId);
    await db.update(questions).set({
      ...questionContent,
      ...(formData.has("note") ? {} : { note: current.note }),
    }).where(eq(questions.id, current.id));
  } else {
    await db
      .update(questions)
      .set({ prompt, ...(formData.has("note") ? { note: note || null } : {}) })
      .where(eq(questions.id, current.id));
  }
  redirect(`/host/r/${current.roundId}?saved=question-updated`);
}

export async function moveQuestion(formData: FormData) {
  await requireHost();
  const questionId = formText(formData, "questionId");
  const direction = z.enum(["up", "down"]).safeParse(formText(formData, "direction"));
  if (!z.string().uuid().safeParse(questionId).success || !direction.success) redirect("/host?error=invalid-question");

  const [current] = await db
    .select({ id: questions.id, roundId: questions.roundId, position: questions.position, status: rounds.status })
    .from(questions)
    .innerJoin(rounds, eq(questions.roundId, rounds.id))
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!current) redirect("/host?error=question-missing");
  if (current.status !== "draft") redirect(`/host/r/${current.roundId}?error=question-locked`);

  const orderedQuestions = await db
    .select({ id: questions.id, position: questions.position })
    .from(questions)
    .where(eq(questions.roundId, current.roundId))
    .orderBy(questions.position);
  const currentIndex = orderedQuestions.findIndex((question) => question.id === current.id);
  const neighbor = orderedQuestions[currentIndex + (direction.data === "up" ? -1 : 1)];
  if (!neighbor) redirect(`/host/r/${current.roundId}`);

  await db
    .update(questions)
    .set({
      position: sql`CASE WHEN ${questions.id} = ${current.id} THEN ${neighbor.position} ELSE ${current.position} END`,
    })
    .where(inArray(questions.id, [current.id, neighbor.id]));
  redirect(`/host/r/${current.roundId}`);
}

export async function deleteQuestion(formData: FormData) {
  await requireHost();
  const questionId = formText(formData, "questionId");
  if (!z.string().uuid().safeParse(questionId).success) redirect("/host?error=invalid-question");

  const [question] = await db
    .select({ id: questions.id, roundId: questions.roundId, status: rounds.status })
    .from(questions)
    .innerJoin(rounds, eq(questions.roundId, rounds.id))
    .where(eq(questions.id, questionId))
    .limit(1);
  if (!question) redirect("/host?error=question-missing");

  const eventSlug = await getEventSlugForRound(question.roundId);
  if (!eventSlug) redirect("/host?error=round-missing");
  if (formText(formData, "confirmation") !== "DELETE") {
    redirect(`/host/r/${question.roundId}?error=delete-not-confirmed`);
  }
  if (question.status !== "draft") redirect(`/host/r/${question.roundId}?error=question-locked`);

  const [submission] = await db.select({ id: submissions.id }).from(submissions).where(eq(submissions.questionId, question.id)).limit(1);
  if (submission) redirect(`/host/r/${question.roundId}?error=question-has-submissions`);

  await db.delete(questions).where(eq(questions.id, question.id));
  redirect(`/host/r/${question.roundId}?saved=question-deleted`);
}

