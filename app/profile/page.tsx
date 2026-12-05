import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment, Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq, ne } from "drizzle-orm";
import { ArrowRight, Check, Home, LineChart, Play, ShieldCheck, Trophy, UserRound } from "lucide-react";
import { auth } from "@/src/lib/auth";
import { isHostUser } from "@/src/lib/host-access";
import { db } from "@/src/db";
import { eventBonusPoints, events, manualScores, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { RouteLoading } from "@/src/components/route-loading";
import { SignOutButton } from "./sign-out-button";
import { formatCorrectAnswer, formatPlayerAnswer, getBlankPromptAnswers } from "@/src/lib/player-history";

export const instant = false;

type RoundHistory = {
  id: string;
  title: string;
  quizTitle: string;
  eventTitle: string;
  status: string;
  latestAt: Date;
  points: number;
  entries: Array<{
    questionId: string;
    position: number;
    prompt: string;
    type: string;
    blankAnswers: string[] | null;
    answer: string;
    correctAnswer: string | null;
    note: string | null;
    points: number;
    isCorrect: boolean | null;
  }>;
};

async function ProfileContent() {
  await connection();
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  const [profile] = await db
    .select({ id: profiles.id, displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.userId, session.user.id))
    .limit(1);

  if (!profile) redirect("/onboarding");

  const [activeEvent] = await db
    .select({ slug: events.slug })
    .from(events)
    .where(eq(events.status, "active"))
    .limit(1);
  const initials = profile.displayName.slice(0, 2).toUpperCase();
  const [submissionHistory, manualHistory, bonusHistory] = await Promise.all([
    db
      .select({
        roundId: rounds.id,
        roundTitle: rounds.title,
        roundType: rounds.type,
        roundStatus: rounds.status,
        quizTitle: quizzes.title,
        eventTitle: events.title,
        questionId: questions.id,
        questionPosition: questions.position,
        prompt: questions.prompt,
        data: questions.data,
        answer: questions.answer,
        note: questions.note,
        response: submissions.response,
        points: submissions.points,
        isCorrect: submissions.isCorrect,
        submittedAt: submissions.submittedAt,
      })
      .from(submissions)
      .innerJoin(questions, eq(submissions.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .innerJoin(events, eq(quizzes.eventId, events.id))
      .where(and(eq(submissions.profileId, profile.id), ne(rounds.status, "draft")))
      .orderBy(desc(submissions.submittedAt)),
    db
      .select({
        roundId: rounds.id,
        roundTitle: rounds.title,
        roundStatus: rounds.status,
        quizTitle: quizzes.title,
        eventTitle: events.title,
        questionId: questions.id,
        questionPosition: questions.position,
        prompt: questions.prompt,
        points: manualScores.points,
        awardedAt: manualScores.awardedAt,
      })
      .from(manualScores)
      .innerJoin(questions, eq(manualScores.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .innerJoin(events, eq(quizzes.eventId, events.id))
      .where(and(eq(manualScores.profileId, profile.id), ne(rounds.status, "draft")))
      .orderBy(desc(manualScores.awardedAt)),
    db
      .select({
        id: eventBonusPoints.id,
        eventTitle: events.title,
        reason: eventBonusPoints.reason,
        points: eventBonusPoints.points,
        awardedAt: eventBonusPoints.awardedAt,
      })
      .from(eventBonusPoints)
      .innerJoin(events, eq(eventBonusPoints.eventId, events.id))
      .where(eq(eventBonusPoints.profileId, profile.id))
      .orderBy(desc(eventBonusPoints.awardedAt)),
  ]);

  const roundsById = new Map<string, RoundHistory>();
  function getHistoryRound(
    roundId: string,
    roundTitle: string,
    quizTitle: string,
    eventTitle: string,
    status: string,
    activityAt: Date,
  ) {
    let item = roundsById.get(roundId);
    if (!item) {
      item = { id: roundId, title: roundTitle, quizTitle, eventTitle, status, latestAt: activityAt, points: 0, entries: [] };
      roundsById.set(roundId, item);
    } else if (activityAt > item.latestAt) {
      item.latestAt = activityAt;
    }
    return item;
  }

  for (const row of submissionHistory) {
    const history = getHistoryRound(row.roundId, row.roundTitle, row.quizTitle, row.eventTitle, row.roundStatus, row.submittedAt);
    history.points += row.points;
    history.entries.push({
      questionId: row.questionId,
      position: row.questionPosition,
      prompt: row.prompt,
      type: row.roundType,
      blankAnswers: row.roundType === "blank" && row.roundStatus === "closed" ? getBlankPromptAnswers(row.answer) : null,
      answer: formatPlayerAnswer(row.roundType, row.response, row.data),
      correctAnswer: row.roundStatus === "closed" ? formatCorrectAnswer(row.roundType, row.answer, row.data) : null,
      note: row.roundStatus === "closed" ? row.note : null,
      points: row.points,
      isCorrect: row.isCorrect,
    });
  }

  for (const row of manualHistory) {
    const history = getHistoryRound(row.roundId, row.roundTitle, row.quizTitle, row.eventTitle, row.roundStatus, row.awardedAt);
    history.points += row.points;
    history.entries.push({
      questionId: row.questionId,
      position: row.questionPosition,
      prompt: row.prompt,
      type: "manual",
      blankAnswers: null,
      answer: "Scored by the host",
      correctAnswer: null,
      note: null,
      points: row.points,
      isCorrect: null,
    });
  }

  const roundHistory = [...roundsById.values()]
    .map((round) => ({ ...round, entries: round.entries.sort((a, b) => a.position - b.position) }))
    .sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());
  const bonusTotal = bonusHistory.reduce((total, award) => total + award.points, 0);

  return (
    <main className="app-shell">
      <aside className="desktop-sidebar">
        <Link className="mini-brand" href="/" aria-label="CCI Benin Quiz home">
          <span>C</span>
          <strong>CCI Benin Quiz</strong>
        </Link>
        <nav className="desktop-app-nav" aria-label="App navigation">
          <Link href="/"><Home size={18} /> Home</Link>
          {activeEvent && <Link href={`/e/${activeEvent.slug}/leaderboard`}><Trophy size={18} /> Leaderboard</Link>}
          <Link className="active" href="/profile"><UserRound size={18} /> Profile</Link>
        </nav>
        <Link className="sidebar-profile active" href="/profile">
          <span>{initials}</span>
          <div><strong>{profile.displayName}</strong><small>Participant</small></div>
        </Link>
      </aside>

      <div className="app-content profile-content">
        <header className="profile-heading">
          <p>YOUR ACCOUNT</p>
          <h1>Profile</h1>
          <span>Manage your player details and account access.</span>
        </header>

        <section className="profile-card" aria-label="Player details">
          <div className="profile-avatar">{initials}</div>
          <div className="profile-identity">
            <p>PLAYER</p>
            <h2>{profile.displayName}</h2>
            {session.user.email && <span>{session.user.email}</span>}
          </div>
          {session.user.emailVerified && <span className="profile-verified">Verified email</span>}
        </section>

        <section className="profile-history" aria-labelledby="profile-round-history-title">
          <div className="profile-history-heading">
            <div>
              <p className="profile-eyebrow">YOUR RESULTS</p>
              <h2 id="profile-round-history-title">Round history</h2>
            </div>
            <span className="profile-history-count">{roundHistory.length} {roundHistory.length === 1 ? "round" : "rounds"}</span>
          </div>
          {roundHistory.length ? (
            <div className="profile-round-list">
              {roundHistory.map((round) => (
                <article className="profile-round-card" key={round.id}>
                  <header className="profile-round-heading">
                    <div>
                      <p>{round.eventTitle} · {round.quizTitle}</p>
                      <h3>{round.title}</h3>
                    </div>
                    <div className="profile-round-score"><strong>{round.points}</strong><span>points</span></div>
                  </header>
                  <div className="profile-answer-list">
                    {round.entries.map((entry) => (
                      <article className="profile-answer-item" key={entry.questionId}>
                        <div className="profile-answer-title">
                          <span>Q{entry.position + 1}</span>
                          <strong>
                            {entry.type === "blank" ? (
                              entry.prompt.split(/(\{\{\d+\}\})/g).map((part, partIndex) => {
                                const marker = /^\{\{(\d+)\}\}$/.exec(part);
                                if (!marker) return <Fragment key={partIndex}>{part}</Fragment>;
                                const filledAnswer = entry.blankAnswers?.[Number(marker[1]) - 1];
                                return (
                                  <span
                                    className={filledAnswer ? "profile-blank-answer" : "profile-blank-placeholder"}
                                    aria-label={filledAnswer ? undefined : "Missing word"}
                                    key={partIndex}
                                  >
                                    {filledAnswer || "________"}
                                  </span>
                                );
                              })
                            ) : entry.prompt}
                          </strong>
                          <b className={entry.isCorrect === null ? "" : entry.isCorrect ? "correct" : "incorrect"}>
                            {entry.points} pts{entry.isCorrect !== null ? entry.isCorrect ? " · Correct" : " · Incorrect" : ""}
                          </b>
                        </div>
                        <p><span>Your answer</span>{entry.answer}</p>
                        {entry.correctAnswer !== null && <p><span>Correct answer</span>{entry.correctAnswer}</p>}
                        {entry.note && <p className="profile-answer-note">{entry.note}</p>}
                      </article>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="profile-history-empty">
              <span><Trophy size={20} /></span>
              <div><strong>No round results yet</strong><p>Your submitted answers and round scores will appear here.</p></div>
            </div>
          )}
        </section>

        <section className="profile-history profile-bonus-history" aria-labelledby="profile-bonus-history-title">
          <div className="profile-history-heading">
            <div>
              <p className="profile-eyebrow">EVENT AWARDS</p>
              <h2 id="profile-bonus-history-title">Bonus points</h2>
            </div>
            <span className="profile-history-count">{bonusTotal} pts total</span>
          </div>
          {bonusHistory.length ? (
            <ul className="profile-bonus-list">
              {bonusHistory.map((award) => (
                <li key={award.id}>
                  <span className="profile-bonus-icon"><Check size={16} /></span>
                  <div><strong>{award.reason}</strong><small>{award.eventTitle} · {award.awardedAt.toLocaleDateString()}</small></div>
                  <b>+{award.points}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="profile-bonus-empty">Event bonus awards will appear here.</p>
          )}
        </section>

        {isHostUser(session.user) && (
          <Link className="host-profile-entry" href="/host">
            <span><ShieldCheck size={20} /></span>
            <div><strong>Host console</strong><small>Manage events, quizzes, and rounds</small></div>
            <ArrowRight size={18} />
          </Link>
        )}

        <section className="profile-account">
          <div>
            <p className="profile-eyebrow">ACCOUNT ACCESS</p>
            <h2>Ready to leave?</h2>
            <p>You can sign back in any time with your registered account.</p>
          </div>
          <SignOutButton />
        </section>
      </div>

      <nav className="bottom-nav" aria-label="App navigation">
        <Link href="/" aria-label="Home"><Home size={20} /><span>Home</span></Link>
        <Link href={activeEvent ? `/e/${activeEvent.slug}/leaderboard` : "/"} aria-label="Leaderboard"><Trophy size={20} /><span>Ranking</span></Link>
        <Link className="nav-play" href="/" aria-label="Play"><Play size={21} fill="currentColor" /></Link>
        <Link href="/" aria-label="Stats"><LineChart size={20} /><span>Stats</span></Link>
        <Link className="active" href="/profile" aria-label="Profile"><UserRound size={20} /><span>Profile</span></Link>
      </nav>
    </main>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<RouteLoading label="Loading your profile" />}>
      <ProfileContent />
    </Suspense>
  );
}
