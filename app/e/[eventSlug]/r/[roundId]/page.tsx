import Link from "next/link";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { and, asc, eq, inArray } from "drizzle-orm";
import { ArrowLeft, Check, Clock3, Trophy } from "lucide-react";
import { z } from "zod";
import { db } from "@/src/db";
import { clueState, events, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { auth } from "@/src/lib/auth";
import { getRemainingSeconds, getRoundDeadline } from "@/src/lib/round-timing";
import { ClueRound } from "./clue-round";
import { RoundForm } from "./round-form";

export const instant = false;

type ChoiceOption = { id: string; text: string };
type FormQuestion = {
  id: string;
  prompt: string;
  options?: ChoiceOption[];
  blankCount?: number;
};

function PlayerNotice({
  title,
  description,
  href,
  linkText,
}: {
  title: string;
  description: string;
  href: string;
  linkText: string;
}) {
  return (
    <main className="round-state-screen">
      <section className="round-state-card">
        <span className="round-state-icon"><Clock3 size={22} /></span>
        <p className="round-form-eyebrow">CCI BENIN QUIZ</p>
        <h1>{title}</h1>
        <p>{description}</p>
        <Link href={href}><ArrowLeft size={16} /> {linkText}</Link>
      </section>
    </main>
  );
}

export default async function PlayPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string; roundId: string }>;
  searchParams: Promise<{ error?: string; submitted?: string; clue?: string }>;
}) {
  const [{ eventSlug, roundId }, query] = await Promise.all([params, searchParams]);
  await connection();
  const { data: session, error: authError } = await auth.getSession();
  if (authError) throw authError;
  if (!session?.user) redirect("/login");

  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.userId, session.user.id))
    .limit(1);
  if (!profile) redirect("/onboarding");

  const [round] = await db
    .select({
      id: rounds.id,
      type: rounds.type,
      title: rounds.title,
      intro: rounds.intro,
      status: rounds.status,
      pointsConfig: rounds.pointsConfig,
      openedAt: rounds.openedAt,
      durationSeconds: rounds.durationSeconds,
      quizTitle: quizzes.title,
    })
    .from(rounds)
    .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
    .innerJoin(events, eq(quizzes.eventId, events.id))
    .where(and(eq(rounds.id, roundId), eq(events.slug, eventSlug)))
    .limit(1);
  if (!round) notFound();

  const questionRows = await db
    .select({
      id: questions.id,
      prompt: questions.prompt,
      data: questions.data,
    })
    .from(questions)
    .where(eq(questions.roundId, round.id))
    .orderBy(asc(questions.position));

  if (questionRows.length === 0) {
    return (
      <PlayerNotice
        title="No questions yet"
        description="The gamesmaster has not added any questions to this round."
        href="/"
        linkText="Back to rounds"
      />
    );
  }

  const questionIds = questionRows.map((question) => question.id);
  const [submissionRows, clueRows] = await Promise.all([
    db
      .select({
        questionId: submissions.questionId,
        isCorrect: submissions.isCorrect,
        points: submissions.points,
      })
      .from(submissions)
      .where(and(eq(submissions.profileId, profile.id), inArray(submissions.questionId, questionIds))),
    round.type === "clues"
      ? db
          .select({ questionId: clueState.questionId, revealed: clueState.revealed })
          .from(clueState)
          .where(and(eq(clueState.profileId, profile.id), inArray(clueState.questionId, questionIds)))
      : Promise.resolve([]),
  ]);
  const submissionsByQuestion = new Map(submissionRows.map((row) => [row.questionId, row]));
  const clueProgress = new Map(clueRows.map((row) => [row.questionId, row.revealed]));
  const totalPoints = submissionRows.reduce((total, row) => total + row.points, 0);
  const roundComplete = questionRows.every((question) => submissionsByQuestion.has(question.id));
  const eventHome = "/";

  if (roundComplete) {
    return (
      <main className="round-state-screen">
        <section className="round-state-card round-complete-card">
          <span className="round-state-icon success"><Check size={23} /></span>
          <p className="round-form-eyebrow">{round.quizTitle}</p>
          <h1>Round complete</h1>
          <p>Your answers have been saved. Your result will appear on the live leaderboard.</p>
          <div className="round-score-total"><Trophy size={18} /><strong>{totalPoints}</strong><span>points</span></div>
          <Link href={eventHome}><ArrowLeft size={16} /> Back to event</Link>
        </section>
      </main>
    );
  }

  if (round.status !== "open") {
    return (
      <PlayerNotice
        title="This round is closed"
        description="The gamesmaster has closed submissions for this round."
        href={eventHome}
        linkText="Back to event"
      />
    );
  }

  if (round.type === "manual") {
    return (
      <PlayerNotice
        title="Played out loud"
        description="This round is played together with the gamesmaster. Your score will appear here after it is entered."
        href={eventHome}
        linkText="Back to event"
      />
    );
  }

  const deadline = getRoundDeadline(round.openedAt, round.durationSeconds);
  const remainingSeconds = getRemainingSeconds(deadline);
  if (remainingSeconds === 0) {
    return (
      <PlayerNotice
        title="Time is up"
        description="The timed submission window for this round has ended."
        href={eventHome}
        linkText="Back to event"
      />
    );
  }

  const errorMessages: Record<string, string> = {
    "already-submitted": "Your answers for this round have already been submitted.",
    "empty-guess": "Enter a guess before checking it.",
    "invalid-response": "That answer could not be accepted. Please try again.",
    closed: "This round has closed. Your unsent answers were not submitted.",
    expired: "The submission window has ended.",
    "wrong-form": "This round uses a different play format.",
  };
  const message = query.error ? errorMessages[query.error] ?? "There was a problem with your submission." : undefined;

  if (round.type === "clues") {
    const clueQuestions = questionRows.map((question) => {
      const data = z.object({ clues: z.array(z.string().min(1)).length(3) }).safeParse(question.data);
      if (!data.success) throw new Error(`Question ${question.id} has invalid clue data.`);
      const result = submissionsByQuestion.get(question.id);
      const revealed = clueProgress.get(question.id) ?? 1;
      if (revealed < 1 || revealed > 3) throw new Error(`Question ${question.id} has invalid clue progress.`);
      return {
        id: question.id,
        prompt: question.prompt,
        revealedClues: data.data.clues.slice(0, revealed),
        result: result ? { isCorrect: result.isCorrect, points: result.points } : null,
      };
    });

    return (
      <>
        {message && <p className="round-form-error round-form-error-floating" role="alert">{message}</p>}
        <ClueRound
          roundId={round.id}
          roundTitle={round.title}
          quizTitle={round.quizTitle}
          intro={round.intro}
          questions={clueQuestions}
          initialDeadline={deadline}
          initialSeconds={remainingSeconds}
        />
      </>
    );
  }

  if (round.type !== "binary" && round.type !== "choice" && round.type !== "blank") {
    throw new Error(`Unsupported player round type: ${round.type}`);
  }

  const formQuestions: FormQuestion[] = questionRows.map((question) => {
    const base = { id: question.id, prompt: question.prompt };
    if (round.type === "choice") {
      const parsed = z.object({
        options: z.array(z.object({ id: z.string().min(1), text: z.string() })).min(2).max(6),
      }).safeParse(question.data);
      if (!parsed.success) throw new Error(`Question ${question.id} has invalid choice options.`);
      return { ...base, options: parsed.data.options };
    }
    if (round.type === "blank") {
      const parsed = z.object({ blanks: z.number().int().positive() }).safeParse(question.data);
      if (!parsed.success) throw new Error(`Question ${question.id} has invalid blank data.`);
      return { ...base, blankCount: parsed.data.blanks };
    }
    return base;
  });

  return (
    <RoundForm
      roundId={round.id}
      roundTitle={round.title}
      quizTitle={round.quizTitle}
      intro={round.intro}
      roundType={round.type}
      questions={formQuestions}
      initialDeadline={deadline}
      initialSeconds={remainingSeconds}
      error={message}
    />
  );
}
