import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "@/src/lib/auth";
import { db } from "@/src/db";
import { profiles } from "@/src/db/schema";
import { Suspense } from "react";
import { connection } from "next/server";
import { RouteLoading } from "@/src/components/route-loading";
import { ArrowRight } from "lucide-react";

export const instant = false;

async function OnboardingContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await connection();
  const { error: formError } = await searchParams;
  const { data: session, error } = await auth.getSession();
  if (error) throw error;
  if (!session?.user) redirect("/login");

  const existing = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.userId, session.user.id)).limit(1);
  if (existing[0]) redirect("/");

  async function setDisplayName(formData: FormData) {
    "use server";
    const { data: current, error: sessionError } = await auth.getSession();
    if (sessionError) throw sessionError;
    if (!current?.user) redirect("/login");

    const name = String(formData.get("displayName") ?? "").trim();
    const key = name.toLowerCase();
    if (!/^[A-Za-z0-9][A-Za-z0-9_. -]{2,19}$/.test(name)) redirect("/onboarding?error=invalid-name");

    const [created] = await db.insert(profiles).values({
      userId: current.user.id,
      displayName: name,
      displayNameKey: key,
    }).onConflictDoNothing().returning({ id: profiles.id });

    if (!created) {
      const [existing] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.userId, current.user.id))
        .limit(1);
      if (existing) redirect("/");
      redirect("/onboarding?error=name-taken");
    }

    redirect("/");
  }

  return (
    <main className="onboarding-screen">
      <section className="onboarding-intro">
        <div className="mini-brand onboarding-brand" aria-label="CCI Benin Quiz">
          <span>C</span>
          <strong>CCI Benin Quiz</strong>
        </div>
        <div className="onboarding-intro-copy">
          <p>PLAYER SETUP · 01 OF 01</p>
          <h1>Make your<br />mark.</h1>
          <span>Pick a name your friends will recognize on the leaderboard.</span>
        </div>
        <span className="onboarding-orbit" aria-hidden="true" />
      </section>

      <section className="onboarding-panel">
        <div className="onboarding-card">
          <p className="onboarding-eyebrow">YOUR PLAYER PROFILE</p>
          <h2>What should we<br />call you?</h2>
          <p className="onboarding-description">This is the name other players will see when you climb the leaderboard.</p>
          {formError === "name-taken" && <p className="form-error" role="alert">That display name is already in use. Try another one.</p>}
          {formError === "invalid-name" && <p className="form-error" role="alert">Use 3–20 letters, numbers, spaces, dots, underscores or dashes.</p>}
          <form className="name-form" action={setDisplayName}>
            <label htmlFor="display-name">Display name</label>
            <input
              id="display-name"
              name="displayName"
              minLength={3}
              maxLength={20}
              pattern="[A-Za-z0-9][A-Za-z0-9_. -]{2,19}"
              autoComplete="nickname"
              required
            />
            <span className="onboarding-help">3–20 characters · Letters, numbers, spaces, dots, underscores or dashes</span>
            <button type="submit">Enter the games <ArrowRight size={18} /></button>
          </form>
        </div>
      </section>
    </main>
  );
}

export default function OnboardingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <Suspense fallback={<RouteLoading label="Setting up your profile" />}>
      <OnboardingContent searchParams={searchParams} />
    </Suspense>
  );
}
