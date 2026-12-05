# CCI Benin Quiz

A mobile-first quiz game for CCI Benin Reboot Camp 2026.

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

The Neon project is linked to this app. For local setup, copy the required Neon values into `.env.local`:

- `DATABASE_URL` and `DATABASE_URL_UNPOOLED`
- `NEON_AUTH_BASE_URL`
- `NEON_AUTH_COOKIE_SECRET` (at least 32 characters)
- `ADMIN_EMAILS` (comma-separated verified email addresses allowed to host)

## Database

```bash
npm run db:generate
npm run db:migrate
```

Drizzle uses `DATABASE_URL_UNPOOLED` for schema operations and falls back to `DATABASE_URL`. The timed-round migration is additive and adds `rounds.duration_seconds`; it is designed for the existing app schema. Review generated SQL before applying any future migration, and do not use `db:push` against production.

## Authentication

Authentication is provided by Neon Auth through `@neon/auth`. The Next.js route handler and proxy use the Neon Auth server SDK; the login page uses its browser client. Sign-up requires email verification by OTP. Configure an email provider and any social OAuth providers in the Neon Console before enabling those options for users.

To generate a local cookie secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Set the output as `NEON_AUTH_COOKIE_SECRET` in `.env.local`. Never commit `.env.local`.

## Host console

The host console is available at `/host`. Add one or more verified account emails to `ADMIN_EMAILS` in `.env.local` for local development and to the deployment's environment variables in production. Separate multiple addresses with commas. Only signed-in accounts with a verified email matching this list can access host pages or submit host actions.

Create an event at `/host`, then open it to create quizzes and rounds. Open a round's editor to add type-specific questions. Non-manual rounds need at least one question before they can be opened.

Hosts can edit an event's name and URL slug, and edit each round's title, instructions, time limit, and type. A round's type can be changed only while it is Draft and has no questions; changing it resets the scoring configuration for that type. An open round's deadline is recalculated from its original opening time, and players' countdowns sync to time-limit changes. A closed round uses its updated limit the next time it is reopened. Each question has its own edit form. Answer keys and options can be changed only while a round is Draft and the question has no submissions; after that, the prompt and note remain editable while scoring details are locked.

New rounds default to a shared five-minute timer. The host can choose no timer or a limit from 1 to 60 minutes. The countdown starts when the host opens the round; reopening it starts a fresh window. Binary, multiple-choice, and fill-in-the-blank rounds show all questions on one form and submit the answers together. Answers left blank score zero. The form auto-submits at the deadline. Clue rounds keep their progressive clue flow but use the same round-wide timer; unanswered clues are finalized with zero points when time expires. Manual rounds remain host-scored.

The event leaderboard refreshes every five seconds while its tab is visible and refreshes immediately when the tab becomes visible again.

Events, quizzes, and rounds can be deleted from their respective lists. Deletion cascades to nested content and any related submissions or scores; the console requires confirmation before proceeding. Questions can be deleted while their round is in Draft and they have no submissions.

The player profile shows round-by-round points and submitted answers. Correct answers and notes appear after a round closes; missing-word prompts fill with the accepted answer in green after closing and show blank lines before then. Hosts can open **Players & points** from an event console to browse all registered profiles and append event bonus points with a reason; these awards appear in the player's profile and event leaderboard. Apply the additive event bonus points migration with `npm run db:migrate` before deploying this feature.
