import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { ArrowUpRight, Home, LineChart, Play, ShieldCheck, Sparkles, Trophy, UserRound } from "lucide-react";
import { auth } from "@/src/lib/auth";
import { isHostUser } from "@/src/lib/host-access";
import { db } from "@/src/db";
import { events, profiles, quizzes, rounds } from "@/src/db/schema";
import { RouteLoading } from "@/src/components/route-loading";

export const instant = false;

async function EventHomeContent() {
  await connection();
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  let profileName = "";
  let activeEvent = null;
  let openRounds: Array<{ id: string; title: string; intro: string | null; type: string }> = [];

  const profileRows = await db
    .select({ displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.userId, session.user.id))
    .limit(1);
  profileName = profileRows[0]?.displayName ?? "";

  const eventRows = await db
    .select()
    .from(events)
    .where(eq(events.status, "active"))
    .orderBy(desc(events.createdAt))
    .limit(1);
  activeEvent = eventRows[0] ?? null;

  if (activeEvent) {
    openRounds = await db
      .select({
        id: rounds.id,
        title: rounds.title,
        intro: rounds.intro,
        type: rounds.type,
      })
      .from(rounds)
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, activeEvent.id), eq(rounds.status, "open")))
      .limit(6);
    openRounds = openRounds.filter((round) => round.type !== "manual");
  }

  if (!profileName) redirect("/onboarding");

  const featuredRound = openRounds[0];

  return (
    <main className="app-shell">
      <aside className="desktop-sidebar">
        <Link className="mini-brand" href="/" aria-label="CCI Benin Quiz home">
          <span>C</span>
          <strong>CCI Benin Quiz</strong>
        </Link>
        <nav className="desktop-app-nav" aria-label="App navigation">
          <Link className="active" href="/"><Home size={18} /> Home</Link>
          <Link href={activeEvent ? `/e/${activeEvent.slug}/leaderboard` : "/"}><Trophy size={18} /> Leaderboard</Link>
          <Link href="/"><LineChart size={18} /> My stats</Link>
          {isHostUser(session.user) && <Link href="/host"><ShieldCheck size={18} /> Host console</Link>}
        </nav>
        <Link className="sidebar-profile" href="/profile">
          <span>{profileName.slice(0, 2).toUpperCase()}</span>
          <div><strong>{profileName}</strong><small>Participant</small></div>
        </Link>
      </aside>

      <div className="app-content">
        <section className="app-header">
          <div>
            <p className="mobile-brand-label">CCI Benin Quiz</p>
            <p className="welcome-label">Welcome back</p>
          </div>
          <div className="header-actions">
            {isHostUser(session.user) && <Link className="host-entry-mini" href="/host"><ShieldCheck size={15} /> Host</Link>}
            <Link className="avatar-small" href="/profile" aria-label="View profile">{profileName.slice(0, 2).toUpperCase()}</Link>
          </div>
        </section>

        <section className="welcome">
          <p>{activeEvent?.title ?? "No active event"}</p>
          <h1>Choose your<br />challenge</h1>
        </section>

        <div className="dashboard-body">
          {featuredRound ? (
            <Link className="feature-game" href={`/e/${activeEvent?.slug}/r/${featuredRound.id}`}>
              <div className="feature-copy">
                <span>OPEN ROUND</span>
                <h3>{featuredRound.title}</h3>
                <p>{featuredRound.intro ?? "Answer the questions and earn points."}</p>
              </div>
              <div className="feature-art" aria-hidden="true">
                <span className="shape shape-one" />
                <span className="shape shape-two" />
                <span className="shape shape-three" />
              </div>
              <span className="round-play"><ArrowUpRight size={20} /></span>
            </Link>
          ) : (
            <div className="empty-feature">
              <span className="empty-feature-icon"><Sparkles size={24} /></span>
              <div>
                <span>No open rounds</span>
                <p>New rounds will appear here when the gamesmaster opens them.</p>
              </div>
            </div>
          )}

          <section className="game-section">
            <div className="section-title">
              <h2>Rounds</h2>
              {activeEvent && <span><LineChart size={16} /> Live</span>}
            </div>
            <div className="recent-list">
              {openRounds.map((round) => (
                <Link className="recent-card" href={`/e/${activeEvent?.slug}/r/${round.id}`} key={round.id}>
                  <span className="recent-icon">{round.title.slice(0, 2).toUpperCase()}</span>
                  <div>
                    <strong>{round.title}</strong>
                    <span>{round.intro ?? "Open round"}</span>
                  </div>
                  <span className="recent-play">Play</span>
                </Link>
              ))}
              {openRounds.length === 0 && (
                <div className="empty-list">There are no rounds available yet.</div>
              )}
            </div>
          </section>
        </div>
      </div>

      <nav className="bottom-nav" aria-label="App navigation">
        <Link className="active" href="/" aria-label="Home"><Home size={20} /><span>Home</span></Link>
        <Link href={activeEvent ? `/e/${activeEvent.slug}/leaderboard` : "/"} aria-label="Leaderboard"><Trophy size={20} /><span>Ranking</span></Link>
        <Link className="nav-play" href={featuredRound ? `/e/${activeEvent?.slug}/r/${featuredRound.id}` : "/"} aria-label="Play"><Play size={21} fill="currentColor" /></Link>
        <Link href="/" aria-label="Stats"><LineChart size={20} /><span>Stats</span></Link>
        <Link href="/profile" aria-label="Profile"><UserRound size={20} /><span>Profile</span></Link>
      </nav>
    </main>
  );
}

export default function EventHome() {
  return (
    <Suspense fallback={<RouteLoading label="Loading your quiz" />}>
      <EventHomeContent />
    </Suspense>
  );
}
