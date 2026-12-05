import Link from "next/link";
import { and, asc, eq, ne } from "drizzle-orm";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { Home, LineChart, Play, ShieldCheck, Trophy, UserRound, Users } from "lucide-react";
import { db } from "@/src/db";
import { eventBonusPoints, events, manualScores, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { auth } from "@/src/lib/auth";
import { isHostUser } from "@/src/lib/host-access";
import { RouteLoading } from "@/src/components/route-loading";
import { LeaderboardAutoRefresh } from "./auto-refresh";

type Leader = { profileId: string; name: string; points: number; rank: number };

export const instant = false;

async function LeaderboardContent({
  params,
}: {
  params: Promise<{ eventSlug: string }>;
}) {
  const { eventSlug } = await params;
  await connection();
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  const [[profile], [event]] = await Promise.all([
    db
      .select({ id: profiles.id, displayName: profiles.displayName })
      .from(profiles)
      .where(eq(profiles.userId, session.user.id))
      .limit(1),
    db
      .select({ id: events.id, slug: events.slug, title: events.title })
      .from(events)
      .where(eq(events.slug, eventSlug))
      .limit(1),
  ]);
  if (!profile) redirect("/onboarding");
  if (!event) notFound();

  const [submissionRows, manualRows, bonusRows, openRounds] = await Promise.all([
    db
      .select({
        profileId: submissions.profileId,
        name: profiles.displayName,
        points: submissions.points,
        submittedAt: submissions.submittedAt,
      })
      .from(submissions)
      .innerJoin(profiles, eq(submissions.profileId, profiles.id))
      .innerJoin(questions, eq(submissions.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, event.id), ne(rounds.status, "draft"))),
    db
      .select({
        profileId: manualScores.profileId,
        name: profiles.displayName,
        points: manualScores.points,
        submittedAt: manualScores.awardedAt,
      })
      .from(manualScores)
      .innerJoin(profiles, eq(manualScores.profileId, profiles.id))
      .innerJoin(questions, eq(manualScores.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, event.id), ne(rounds.status, "draft"))),
    db
      .select({
        profileId: eventBonusPoints.profileId,
        name: profiles.displayName,
        points: eventBonusPoints.points,
        submittedAt: eventBonusPoints.awardedAt,
      })
      .from(eventBonusPoints)
      .innerJoin(profiles, eq(eventBonusPoints.profileId, profiles.id))
      .where(eq(eventBonusPoints.eventId, event.id)),
    db
      .select({ id: rounds.id })
      .from(rounds)
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, event.id), eq(rounds.status, "open"), ne(rounds.type, "manual")))
      .orderBy(asc(quizzes.position), asc(rounds.position))
      .limit(1),
  ]);

  const totals = new Map<string, { name: string; points: number; lastAt: Date }>();
  for (const row of [...submissionRows, ...manualRows, ...bonusRows]) {
    const current = totals.get(row.profileId);
    const at = row.submittedAt ?? new Date(0);
    totals.set(row.profileId, {
      name: row.name,
      points: (current?.points ?? 0) + row.points,
      lastAt: at > (current?.lastAt ?? new Date(0)) ? at : (current?.lastAt ?? at),
    });
  }

  const sorted = [...totals.entries()]
    .map(([profileId, value]) => ({ profileId, ...value }))
    .sort((a, b) => b.points - a.points || a.lastAt.getTime() - b.lastAt.getTime() || a.name.localeCompare(b.name));

  const leaders: Leader[] = [];
  let previousPoints: number | null = null;
  let previousRank = 0;
  sorted.forEach((row, index) => {
    const rank = row.points === previousPoints ? previousRank : index + 1;
    leaders.push({ profileId: row.profileId, name: row.name, points: row.points, rank });
    previousPoints = row.points;
    previousRank = rank;
  });

  const myStanding = leaders.find((leader) => leader.profileId === profile.id);
  const playHref = openRounds[0] ? `/e/${event.slug}/r/${openRounds[0].id}` : "/";
  const initials = profile.displayName.slice(0, 2).toUpperCase();
  const podium = leaders.length >= 3
    ? [
        { leader: leaders[1], slot: "second" },
        { leader: leaders[0], slot: "first" },
        { leader: leaders[2], slot: "third" },
      ]
    : [];

  return (
    <main className="app-shell leaderboard-app">
      <aside className="desktop-sidebar">
        <Link className="mini-brand" href="/" aria-label="CCI Benin Quiz home">
          <span>C</span>
          <strong>CCI Benin Quiz</strong>
        </Link>
        <nav className="desktop-app-nav" aria-label="App navigation">
          <Link href="/"><Home size={18} /> Home</Link>
          <Link className="active" href={`/e/${event.slug}/leaderboard`} aria-current="page"><Trophy size={18} /> Leaderboard</Link>
          <Link href={playHref}><Play size={18} /> Play a round</Link>
          {isHostUser(session.user) && <Link href="/host"><ShieldCheck size={18} /> Host console</Link>}
        </nav>
        <Link className="sidebar-profile" href="/profile">
          <span>{initials}</span>
          <div><strong>{profile.displayName}</strong><small>Participant</small></div>
        </Link>
      </aside>

      <div className="app-content leaderboard-content">
        <header className="app-header leaderboard-app-header">
          <div>
            <p className="mobile-brand-label">CCI Benin Quiz</p>
            <p className="welcome-label">{event.title}</p>
          </div>
          <div className="header-actions">
            {isHostUser(session.user) && <Link className="host-entry-mini" href="/host"><ShieldCheck size={15} /> Host</Link>}
            <Link className="avatar-small" href="/profile" aria-label="View profile">{initials}</Link>
          </div>
        </header>

        <div className="leaderboard-page">
          <header className="leaderboard-heading">
            <div>
              <p className="leaderboard-eyebrow">{event.title} · LIVE EVENT</p>
              <h1>Leaderboard</h1>
              <p className="leaderboard-description">See how participants are ranking as the event unfolds.</p>
            </div>
            <LeaderboardAutoRefresh />
          </header>

          <section className="leaderboard-summary" aria-label="Leaderboard summary">
            <article className="leaderboard-summary-card">
              <span className="leaderboard-summary-icon"><Users size={18} /></span>
              <div><strong>{leaders.length}</strong><span>Players scored</span></div>
            </article>
            <article className="leaderboard-summary-card">
              <span className="leaderboard-summary-icon"><Trophy size={18} /></span>
              <div><strong>{leaders[0]?.points ?? 0}</strong><span>Top score</span></div>
            </article>
            <article className="leaderboard-summary-card">
              <span className="leaderboard-summary-icon"><UserRound size={18} /></span>
              <div><strong>{myStanding ? `#${myStanding.rank}` : "—"}</strong><span>Your position</span></div>
            </article>
          </section>

          {podium.length > 0 && (
            <section className="leaderboard-podium-panel" aria-label="Top three participants">
              <div className="leaderboard-section-heading">
                <div><p className="leaderboard-eyebrow">TOP PERFORMERS</p><h2>Leading the way</h2></div>
                <Trophy size={20} aria-hidden="true" />
              </div>
              <div className="leaderboard-podium">
                {podium.map(({ leader, slot }) => (
                  <article className={`leaderboard-podium-card ${slot}`} key={leader.profileId}>
                    <div className="leaderboard-podium-content">
                      <span className="leaderboard-podium-medal"><Trophy size={slot === "first" ? 20 : 17} /></span>
                      <span className="leaderboard-podium-avatar">{leader.name.slice(0, 2).toUpperCase()}</span>
                      <strong>{leader.name}</strong>
                      <span className="leaderboard-podium-score">{leader.points} points</span>
                      <span className="leaderboard-podium-rank">#{leader.rank}</span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="leaderboard-ranking-panel">
            <div className="leaderboard-section-heading ranking-heading">
              <div><p className="leaderboard-eyebrow">EVENT STANDINGS</p><h2>Player rankings</h2></div>
              <span className="leaderboard-player-count">{leaders.length} {leaders.length === 1 ? "player" : "players"}</span>
            </div>

            {leaders.length > 0 ? (
              <ol className="leaderboard-list">
                {leaders.map((leader) => (
                  <li className={`leaderboard-row ${leader.profileId === profile.id ? "is-you" : ""}`} key={leader.profileId}>
                    <span className="leaderboard-row-rank">#{leader.rank}</span>
                    <span className="leaderboard-row-avatar">{leader.name.slice(0, 2).toUpperCase()}</span>
                    <strong className="leaderboard-row-name">{leader.name}</strong>
                    {leader.profileId === profile.id && <span className="leaderboard-you-badge">You</span>}
                    <b className="leaderboard-row-score">{leader.points}<span>pts</span></b>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="leaderboard-empty">
                <span><Trophy size={25} /></span>
                <h3>No scores yet</h3>
                <p>Rankings will appear here as players complete rounds.</p>
                <Link href={playHref}>Explore the event <LineChart size={16} /></Link>
              </div>
            )}
          </section>
        </div>
      </div>

      <nav className="bottom-nav leaderboard-bottom-nav" aria-label="App navigation">
        <Link href="/" aria-label="Home"><Home size={20} /><span>Home</span></Link>
        <Link className="active" href={`/e/${event.slug}/leaderboard`} aria-label="Leaderboard" aria-current="page"><Trophy size={20} /><span>Ranking</span></Link>
        <Link className="nav-play" href={playHref} aria-label="Play"><Play size={21} fill="currentColor" /></Link>
        <Link href="/" aria-label="Stats"><LineChart size={20} /><span>Stats</span></Link>
        <Link href="/profile" aria-label="Profile"><UserRound size={20} /><span>Profile</span></Link>
      </nav>
    </main>
  );
}

export default function LeaderboardPage({ params }: { params: Promise<{ eventSlug: string }> }) {
  return (
    <Suspense fallback={<RouteLoading label="Loading leaderboard" />}>
      <LeaderboardContent params={params} />
    </Suspense>
  );
}
