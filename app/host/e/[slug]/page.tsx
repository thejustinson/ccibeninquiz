import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { ArrowLeft, ArrowUpRight, Check, Layers3, Pencil, Plus, Trash2, Users } from "lucide-react";
import { db } from "@/src/db";
import { events, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { requireHost } from "@/src/lib/host-access";
import { changeEventStatus, createQuiz, createRound, deleteQuiz, deleteRound, updateEventDetails, updateRoundStatus } from "../../actions";
import { ConfirmDeleteButton, ConfirmSubmit, HostFeedback } from "../../components";

export const instant = false;

const roundTypes = [
  ["binary", "Scripture or Not"],
  ["choice", "Multiple choice"],
  ["blank", "Missing Word"],
  ["clues", "Who Am I? · clues"],
  ["manual", "Five in Five · manual"],
] as const;
const roundDurations = Array.from({ length: 61 }, (_, minute) => minute);

export default async function HostEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ error?: string; saved?: string; edit?: string }>;
}) {
  await connection();
  await requireHost();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { error, saved, edit } = query;
  const [event] = await db
    .select()
    .from(events)
    .where(eq(events.slug, slug))
    .limit(1);
  if (!event) notFound();

  const quizRows = await db
    .select()
    .from(quizzes)
    .where(eq(quizzes.eventId, event.id))
    .orderBy(asc(quizzes.position));

  const quizGroups = await Promise.all(quizRows.map(async (quiz) => {
    const roundRows = await db
      .select()
      .from(rounds)
      .where(eq(rounds.quizId, quiz.id))
      .orderBy(asc(rounds.position));

    const summaries = await Promise.all(roundRows.map(async (round) => {
      const questionRows = await db.select({ id: questions.id }).from(questions).where(eq(questions.roundId, round.id));
      const players = await db
        .select({ profileId: submissions.profileId })
        .from(submissions)
        .innerJoin(questions, eq(submissions.questionId, questions.id))
        .where(eq(questions.roundId, round.id));
      return { round, questionCount: questionRows.length, playerCount: new Set(players.map((row) => row.profileId)).size };
    }));

    return { quiz, rounds: summaries };
  }));

  return (
    <div className="host-page">
      <Link className="host-back-link-inline" href="/host"><ArrowLeft size={16} /> All events</Link>
      <header className="host-page-heading event-heading">
        <p className="host-eyebrow">EVENT CONSOLE</p>
        <div className="host-title-row">
          <div>
            <h1>{event.title}</h1>
            <p>/{event.slug}</p>
          </div>
          <span className={`host-status event-${event.status}`}>{event.status}</span>
        </div>
        <div className="host-heading-actions">
          <Link className="host-button secondary" href={`/host/e/${event.slug}/players`}><Users size={15} /> Players & points</Link>
          <Link className="host-button secondary" href={`/host/e/${event.slug}?edit=1`}><Pencil size={15} /> Edit event</Link>
          <form action={changeEventStatus}>
            <input type="hidden" name="eventId" value={event.id} />
            <input type="hidden" name="status" value={event.status === "ended" ? "active" : "ended"} />
            {event.status === "ended" ? (
              <button className="host-button secondary" type="submit">Reopen event</button>
            ) : (
              <ConfirmSubmit className="host-button secondary" message="End this event? This will mark it complete and show the champion banner." >
                End event
              </ConfirmSubmit>
            )}
          </form>
        </div>
      </header>

      <HostFeedback error={error} saved={saved} />

      {edit === "1" && (
        <section className="host-panel host-edit-event-panel">
          <div className="host-panel-heading">
            <div><p className="host-eyebrow">EVENT DETAILS</p><h2>Edit event</h2></div>
          </div>
          <form className="host-form host-event-form" action={updateEventDetails}>
            <input type="hidden" name="eventId" value={event.id} />
            <label>
              Event name
              <input name="title" defaultValue={event.title} minLength={3} maxLength={120} required />
            </label>
            <label>
              URL slug
              <input name="slug" defaultValue={event.slug} minLength={3} maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
              <small>Changing the slug changes this event&apos;s URL; previous links will no longer work.</small>
            </label>
            <div className="host-form-actions">
              <button className="host-button primary" type="submit"><Check size={16} /> Save event</button>
              <Link className="host-button secondary" href={`/host/e/${event.slug}`}>Cancel</Link>
            </div>
          </form>
        </section>
      )}

      <section className="host-panel host-create-panel">
        <div className="host-panel-heading">
          <div><p className="host-eyebrow">ORGANIZE THE GAMES</p><h2>Add a quiz</h2></div>
          <span className="host-panel-icon"><Plus size={20} /></span>
        </div>
        <form className="host-form host-inline-form" action={createQuiz}>
          <input type="hidden" name="eventId" value={event.id} />
          <label>
            Quiz or day name
            <input name="title" placeholder="Day 1 Games" minLength={2} maxLength={120} required />
          </label>
          <button className="host-button primary" type="submit"><Plus size={17} /> Add quiz</button>
        </form>
      </section>

      <section className="host-quiz-list">
        <div className="host-section-heading">
          <div><p className="host-eyebrow">EVENT CONTENT</p><h2>Quizzes <span>{quizGroups.length}</span></h2></div>
        </div>
        {quizGroups.length ? quizGroups.map(({ quiz, rounds: quizRounds }) => (
          <article className="host-quiz-card" key={quiz.id}>
            <header className="host-quiz-heading">
              <span className="host-quiz-icon"><Layers3 size={19} /></span>
              <div><p className="host-eyebrow">QUIZ {String(quiz.position + 1).padStart(2, "0")}</p><h3>{quiz.title}</h3></div>
              <form className="host-delete-form" action={deleteQuiz}>
                <input type="hidden" name="quizId" value={quiz.id} />
                <ConfirmDeleteButton
                  className="host-delete-button host-delete-icon"
                  message={`Permanently delete “${quiz.title}” and all its rounds, questions, submissions, and scores? This cannot be undone.`}
                >
                  <Trash2 size={17} /><span className="sr-only">Delete quiz</span>
                </ConfirmDeleteButton>
              </form>
            </header>

            {quizRounds.length ? (
              <div className="host-round-list">
                {quizRounds.map(({ round, questionCount, playerCount }) => (
                  <div className="host-round-row" key={round.id}>
                    <Link className="host-round-info" href={`/host/r/${round.id}`}>
                      <strong><span>{round.title}</span><Pencil size={13} aria-hidden="true" /></strong>
                      <span>{round.type} · {questionCount} {questionCount === 1 ? "question" : "questions"} · {playerCount} players submitted</span>
                    </Link>
                    <span className={`host-status round-${round.status}`}>{round.status}</span>
                    <form className="host-round-status-form" action={updateRoundStatus}>
                      <input type="hidden" name="roundId" value={round.id} />
                      <input type="hidden" name="status" value={round.status === "draft" ? "open" : round.status === "open" ? "closed" : "open"} />
                      {round.status === "open" ? (
                        <ConfirmSubmit className="host-button compact secondary" message="Close this round? Players will no longer be able to submit, and answers will be revealed.">
                          Close
                        </ConfirmSubmit>
                      ) : (
                        <button className="host-button compact secondary" type="submit">
                          {round.status === "draft" ? "Open round" : "Reopen"}
                        </button>
                      )}
                    </form>
                    <form className="host-round-delete" action={deleteRound}>
                      <input type="hidden" name="roundId" value={round.id} />
                      <ConfirmDeleteButton
                        className="host-delete-button host-delete-icon"
                        message={`Permanently delete “${round.title}”, its questions, submissions, and scores? This cannot be undone.`}
                      >
                        <Trash2 size={16} /><span className="sr-only">Delete round</span>
                      </ConfirmDeleteButton>
                    </form>
                    <Link className="host-icon-link" href={`/host/r/${round.id}`} aria-label={`Edit ${round.title}`}><ArrowUpRight size={18} /></Link>
                  </div>
                ))}
              </div>
            ) : (
              <p className="host-quiet-empty">No rounds in this quiz yet.</p>
            )}

            <details className="host-add-round">
              <summary><Plus size={16} /> Add a round</summary>
              <form className="host-form host-round-form" action={createRound}>
                <input type="hidden" name="quizId" value={quiz.id} />
                <label>
                  Round name
                  <input name="title" placeholder="Scripture or Not" minLength={2} maxLength={120} required />
                </label>
                <label>
                  Game type
                  <select name="type" defaultValue="choice">
                    {roundTypes.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                  </select>
                </label>
                <label>
                  Player instructions <span className="host-optional">optional</span>
                  <textarea name="intro" placeholder="A short introduction shown before the round." maxLength={500} rows={2} />
                </label>
                <label>
                  Round time limit
                  <select name="durationMinutes" defaultValue="5">
                    {roundDurations.map((minutes) => (
                      <option value={minutes} key={minutes}>{minutes === 0 ? "No timer" : `${minutes} ${minutes === 1 ? "minute" : "minutes"}`}</option>
                    ))}
                  </select>
                  <small>Shared countdown begins when you open the round.</small>
                </label>
                <button className="host-button primary" type="submit"><Plus size={17} /> Create round</button>
              </form>
            </details>
          </article>
        )) : (
          <div className="host-empty-state compact-empty">
            <Layers3 size={24} />
            <h3>Give this event its first quiz</h3>
            <p>Quizzes are used to group rounds, for example by day or game session.</p>
          </div>
        )}
      </section>
    </div>
  );
}
