import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { ArrowRight, Home, LineChart, Play, ShieldCheck, Trophy, UserRound } from "lucide-react";
import { auth } from "@/src/lib/auth";
import { isHostUser } from "@/src/lib/host-access";
import { db } from "@/src/db";
import { events, profiles } from "@/src/db/schema";
import { eq } from "drizzle-orm";
import { RouteLoading } from "@/src/components/route-loading";
import { SignOutButton } from "./sign-out-button";

export const instant = false;

async function ProfileContent() {
  await connection();
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  const [profile] = await db
    .select({ displayName: profiles.displayName })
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
        <Link href="/" aria-label="Leaderboard"><Trophy size={20} /><span>Ranking</span></Link>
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
