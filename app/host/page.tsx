import Link from "next/link";
import { connection } from "next/server";
import { desc } from "drizzle-orm";
import { Plus, ArrowUpRight, CalendarDays, Pencil, Trash2 } from "lucide-react";
import { db } from "@/src/db";
import { events } from "@/src/db/schema";
import { requireHost } from "@/src/lib/host-access";
import { createEvent, deleteEvent } from "./actions";
import { ConfirmDeleteButton, HostFeedback } from "./components";

export const instant = false;

export default async function HostHomePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string }>;
}) {
  await connection();
  await requireHost();
  const { error, saved } = await searchParams;
  const eventRows = await db
    .select({
      id: events.id,
      title: events.title,
      slug: events.slug,
      status: events.status,
      createdAt: events.createdAt,
    })
    .from(events)
    .orderBy(desc(events.createdAt));

  return (
    <div className="host-page">
      <header className="host-page-heading">
        <p className="host-eyebrow">GAMESMASTER WORKSPACE</p>
        <h1>Events</h1>
        <p>Create an event, then add quizzes, rounds, and questions from its console.</p>
      </header>

      <HostFeedback error={error} saved={saved} />

      <section className="host-panel host-create-panel">
        <div className="host-panel-heading">
          <div>
            <p className="host-eyebrow">START HERE</p>
            <h2>Create an event</h2>
          </div>
          <span className="host-panel-icon"><Plus size={20} /></span>
        </div>
        <form className="host-form host-event-form" action={createEvent}>
          <label>
            Event name
            <input name="title" placeholder="CCI Benin Reboot Camp 2026" minLength={3} maxLength={120} required />
          </label>
          <label>
            URL slug <span className="host-optional">optional</span>
            <input name="slug" placeholder="reboot-camp-2026" maxLength={80} pattern="[a-zA-Z0-9]+([\-][a-zA-Z0-9]+)*" />
            <small>Lowercase letters, numbers, and hyphens. Generated from the event name if empty.</small>
          </label>
          <button className="host-button primary" type="submit"><Plus size={17} /> Create event</button>
        </form>
      </section>

      <section className="host-event-section">
        <div className="host-section-heading">
          <div>
            <p className="host-eyebrow">YOUR CONTENT</p>
            <h2>All events <span>{eventRows.length}</span></h2>
          </div>
        </div>
        {eventRows.length ? (
          <div className="host-event-list">
            {eventRows.map((event) => (
              <div className="host-event-card" key={event.id}>
                <Link className="host-event-card-link" href={`/host/e/${event.slug}`}>
                  <span className="host-event-icon"><CalendarDays size={21} /></span>
                  <span className="host-event-copy">
                    <strong>{event.title}</strong>
                    <small>/{event.slug}</small>
                    <small>Created {event.createdAt.toLocaleDateString()}</small>
                  </span>
                  <span className={`host-status event-${event.status}`}>{event.status}</span>
                  <ArrowUpRight className="host-card-arrow" size={20} />
                </Link>
                <Link
                  className="host-icon-link host-event-edit"
                  href={`/host/e/${event.slug}?edit=1`}
                  aria-label={`Edit ${event.title}`}
                >
                  <Pencil size={16} />
                </Link>
                <form action={deleteEvent}>
                  <input type="hidden" name="eventId" value={event.id} />
                  <ConfirmDeleteButton
                    className="host-delete-button host-delete-icon"
                    message={`Permanently delete “${event.title}” and all its quizzes, rounds, questions, submissions, and scores? This cannot be undone.`}
                  >
                    <Trash2 size={17} /><span className="sr-only">Delete event</span>
                  </ConfirmDeleteButton>
                </form>
              </div>
            ))}
          </div>
        ) : (
          <div className="host-empty-state">
            <CalendarDays size={24} />
            <h3>Your next quiz starts here</h3>
            <p>Create an event to organize its quizzes and rounds.</p>
          </div>
        )}
      </section>
    </div>
  );
}
