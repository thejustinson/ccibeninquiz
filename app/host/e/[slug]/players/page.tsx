import Link from "next/link";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { and, asc, count, eq, ilike, ne } from "drizzle-orm";
import { ArrowLeft, ChevronLeft, ChevronRight, Plus, Search, Users } from "lucide-react";
import { db } from "@/src/db";
import { eventBonusPoints, events, manualScores, profiles, questions, quizzes, rounds, submissions } from "@/src/db/schema";
import { requireHost } from "@/src/lib/host-access";
import { awardEventPoints } from "../../../actions";
import { HostFeedback } from "../../../components";

export const instant = false;

const pageSize = 50;

export default async function HostEventPlayersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ search?: string; page?: string; error?: string; saved?: string }>;
}) {
  await connection();
  await requireHost();
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [event] = await db
    .select({ id: events.id, slug: events.slug, title: events.title })
    .from(events)
    .where(eq(events.slug, slug))
    .limit(1);
  if (!event) notFound();

  const search = (query.search ?? "").trim().slice(0, 100);
  const safeSearch = search.replace(/[\\%_]/g, "\\$&");
  const profileFilter = search ? ilike(profiles.displayName, `%${safeSearch}%`) : undefined;
  const [profileCountRow] = await db
    .select({ value: count() })
    .from(profiles)
    .where(profileFilter);
  const totalProfiles = profileCountRow?.value ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalProfiles / pageSize));
  const requestedPage = Number.parseInt(query.page ?? "1", 10);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, pageCount) : 1;
  const playerRows = await db
    .select({ id: profiles.id, displayName: profiles.displayName })
    .from(profiles)
    .where(profileFilter)
    .orderBy(asc(profiles.displayName))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  const [submissionRows, manualRows, bonusRows] = await Promise.all([
    db
      .select({ profileId: submissions.profileId, points: submissions.points })
      .from(submissions)
      .innerJoin(questions, eq(submissions.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, event.id), ne(rounds.status, "draft"))),
    db
      .select({ profileId: manualScores.profileId, points: manualScores.points })
      .from(manualScores)
      .innerJoin(questions, eq(manualScores.questionId, questions.id))
      .innerJoin(rounds, eq(questions.roundId, rounds.id))
      .innerJoin(quizzes, eq(rounds.quizId, quizzes.id))
      .where(and(eq(quizzes.eventId, event.id), ne(rounds.status, "draft"))),
    db
      .select({ profileId: eventBonusPoints.profileId, points: eventBonusPoints.points })
      .from(eventBonusPoints)
      .where(eq(eventBonusPoints.eventId, event.id)),
  ]);
  const pointsByProfile = new Map<string, number>();
  for (const row of [...submissionRows, ...manualRows, ...bonusRows]) {
    pointsByProfile.set(row.profileId, (pointsByProfile.get(row.profileId) ?? 0) + row.points);
  }

  function pageHref(targetPage: number) {
    const searchParams = new URLSearchParams();
    if (search) searchParams.set("search", search);
    searchParams.set("page", String(targetPage));
    return `/host/e/${event.slug}/players?${searchParams.toString()}`;
  }

  return (
    <div className="host-page host-event-players-page">
      <Link className="host-back-link-inline" href={`/host/e/${event.slug}`}><ArrowLeft size={16} /> {event.title}</Link>
      <header className="host-page-heading">
        <p className="host-eyebrow">EVENT PARTICIPANTS</p>
        <div className="host-title-row">
          <div><h1>Players</h1><p>All registered profiles and their points for this event.</p></div>
          <span className="host-panel-icon"><Users size={20} /></span>
        </div>
      </header>

      <HostFeedback error={query.error} saved={query.saved} />

      <section className="host-panel host-player-roster-panel">
        <div className="host-panel-heading">
          <div><p className="host-eyebrow">PLAYER ROSTER</p><h2>{totalProfiles} {totalProfiles === 1 ? "player" : "players"}</h2></div>
        </div>
        <form className="host-player-search" method="get">
          <label htmlFor="player-search">Find a player</label>
          <div><Search size={17} /><input id="player-search" name="search" type="search" maxLength={100} defaultValue={search} placeholder="Search display name" /><button className="host-button secondary" type="submit">Search</button></div>
        </form>

        {playerRows.length ? (
          <div className="host-player-roster">
            {playerRows.map((player) => (
              <article className="host-player-row" key={player.id}>
                <div className="host-player-identity">
                  <span>{player.displayName.slice(0, 2).toUpperCase()}</span>
                  <strong>{player.displayName}</strong>
                </div>
                <div className="host-player-event-points"><strong>{pointsByProfile.get(player.id) ?? 0}</strong><span>event points</span></div>
                <details className="host-award-points">
                  <summary><Plus size={15} /> Add bonus</summary>
                  <form className="host-form" action={awardEventPoints}>
                    <input type="hidden" name="eventSlug" value={event.slug} />
                    <input type="hidden" name="profileId" value={player.id} />
                    <input type="hidden" name="search" value={search} />
                    <input type="hidden" name="page" value={String(page)} />
                    <label>
                      Bonus points
                      <input name="points" type="number" min={1} max={1000} step={1} defaultValue={10} required />
                    </label>
                    <label>
                      Reason
                      <input name="reason" minLength={3} maxLength={160} placeholder="For example, teamwork award" required />
                    </label>
                    <button className="host-button primary" type="submit">Add points</button>
                  </form>
                </details>
              </article>
            ))}
          </div>
        ) : (
          <div className="host-quiet-empty">{search ? "No players match that search." : "No profiles have been created yet."}</div>
        )}

        {pageCount > 1 && (
          <nav className="host-player-pagination" aria-label="Player list pages">
            {page > 1 ? <Link className="host-button secondary compact" href={pageHref(page - 1)}><ChevronLeft size={15} /> Previous</Link> : <span />}
            <span>Page {page} of {pageCount}</span>
            {page < pageCount ? <Link className="host-button secondary compact" href={pageHref(page + 1)}>Next <ChevronRight size={15} /></Link> : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}
