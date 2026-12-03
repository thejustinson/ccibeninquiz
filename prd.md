# ccibeninquiz: Product Requirements Document

Version 1.0 · December 2026
Owner: Gamesmaster, CCI Benin

---

## 0. Instructions for the coding agent

Read this whole document before writing code. Then build in the phases listed in section 14, in order. Do not start a phase until the previous one meets its acceptance criteria.

- Stack: Next.js (App Router) + TypeScript, Neon Postgres, Drizzle ORM, Better Auth, Tailwind CSS, deployed on Vercel.
- Before installing or configuring Better Auth, Drizzle, or the Neon driver, read their current official documentation. Do not rely on memory for setup steps or API names.
- Where this document and your instincts disagree, follow this document. If something is unclear or missing, make the smallest reasonable assumption, write it in `ASSUMPTIONS.md`, and continue.
- Correct answers must never reach a player's browser before the round is closed. This is the most important rule in the app (section 9).

---

## 1. Overview

ccibeninquiz is a web app for running scored quiz games for CCI Benin. The first use is the CCI Benin Reboot Camp 2026, held over 3 days on Google Meet, where the gamesmaster runs games during breaks and intervals.

Participants sign in, play rounds on their phones, and earn points. A cumulative leaderboard carries across all 3 days. The overall winner is crowned **CCI Benin Reboot Camp Games Champion 2026**.

The app is built so that new quizzes and events can be added later by creating content, not by changing code.

## 2. Goals and non-goals

### Goals

1. Let the gamesmaster approve each round for play. Players can only play rounds the host has opened.
2. Auto-score five question types: binary, multiple choice, fill-in-the-blank, progressive clues, plus manual scoring for Five in Five.
3. Keep one cumulative leaderboard per event, with per-round and per-quiz views.
4. Provide a large-text leaderboard view the host can share in Google Meet.
5. Make adding a new quiz a content task done in the host console.
6. Work well on phones over mobile data.
7. Let the host set a shared round deadline and let players complete a whole-round form in one submission.

### Non-goals (version 1)

- Live host-paced play (host advancing every player through the same question together).
- Time-based bonus points.
- Realtime sockets. Polling is enough.
- Team play. All games are individual.
- Native mobile apps.
- Payments, prizes handling, or notifications.
- Multiple admin permission levels. There is one role, host.

## 3. Users and roles

| Role | Who | Can do |
|---|---|---|
| Player | Any signed-in participant | Play open rounds, see own results, view leaderboards, review closed rounds |
| Host | Emails listed in `ADMIN_EMAILS` | Everything a player can, plus the host console (section 8) |

Host access is granted only when the signed-in account's email is in `ADMIN_EMAILS` **and** the email is verified. An unverified email/password account must never gain host access.

## 4. Decisions already made

| Topic | Decision |
|---|---|
| Play mode | Open play. Each round is available only while the host has it set to Open. No live pacing. |
| Timed play | The host can set a shared 1–60 minute deadline per round, or leave it untimed. New rounds default to 5 minutes. The timer begins when the host opens the round; reopening restarts it. |
| Player form | Binary, choice, and blank rounds show all questions together and submit once. Empty answers score zero. The form auto-submits at timeout. Clue rounds retain progressive clues under the same deadline; manual rounds stay host-scored. |
| Round control | Host sets each round to Draft, Open, or Closed. |
| Five in Five | Run out loud on Meet. Host enters points manually per player. |
| Reboot Recall | Host writes multiple-choice questions in a quick-add editor, including during the camp. |
| Auth | Sign in with Google, with email and password as a fallback. |
| Identity | Each player picks a unique display name once. Only display names appear on leaderboards. |
| Answer feedback | After submitting, a player sees only "Submitted" or "Correct / Not correct". Correct answers are shown only after the round is closed. |
| Leaderboard | Cumulative across the event. Refreshes by polling every 5 seconds. |
| Changing answers | Not allowed. One submission per question per player. |
| Stack | Next.js, Neon, Drizzle, Better Auth, Tailwind, Vercel. |

## 5. Concepts

- **Event**: a top-level competition, for example "CCI Benin Reboot Camp 2026". The cumulative leaderboard is per event.
- **Quiz**: a group of rounds inside an event, for example "Day 1 Games".
- **Round**: one game instance with a type, an intro, and a status. This is the unit the host opens and closes.
- **Question**: one item in a round. Every round has one or more questions.
- **Submission**: a player's answer to one question, with the points awarded.

Hierarchy: Event → Quiz → Round → Question.

## 6. Games and scoring rules

All six games from the CCI Benin Reboot Camp games sheet map onto five round types.

| Game | Round type | Scoring |
|---|---|---|
| Reboot Recall | `choice` | 10 points for the correct option |
| Scripture or Not | `binary` | 10 points for the correct answer |
| The Imposter | `choice` | 10 points for the correct option |
| Missing Word | `blank` | 10 points per verse, only if every blank is correct |
| Who Am I? | `clues` | 15 / 10 / 5 points for a correct answer on clue 1 / 2 / 3. 0 if not identified after clue 3. |
| Five in Five | `manual` | Host enters 0 to 25 per player per prompt, in steps of 5 (5 points per valid answer, max 25) |

Point values live in each round's `points_config`, so they can differ in other quizzes.

### 6.1 `binary` (Scripture or Not)

- Player sees a statement and two buttons: **SCRIPTURE** and **NOT SCRIPTURE**.
- Correct if the chosen value equals the stored answer.

### 6.2 `choice` (Reboot Recall, The Imposter)

- Player sees a prompt and 2 to 6 options, and picks one.
- Correct if the chosen option id equals the stored answer.
- For The Imposter, the prompt is fixed ("Which one is the imposter?") and the five items are the options.

### 6.3 `blank` (Missing Word)

- The question text contains placeholders `{{1}}`, `{{2}}`, and so on, each shown as a text input.
- A blank is correct if the normalised input equals any normalised accepted answer for that blank.
- The verse scores only if **all** blanks are correct.
- Normalisation, applied to both input and accepted answers: Unicode NFKC, lowercase, trim, remove punctuation, collapse repeated whitespace.

### 6.4 `clues` (Who Am I?)

- The player is shown clue 1 only, with a text input.
- A guess on the current clue is checked against the accepted answers (same normalisation as 6.3).
  - Correct: the question is finalised and points are awarded from `points_config.clues` using the current clue number (15, 10, 5).
  - Wrong, and a later clue exists: the next clue is revealed.
  - Wrong on the last clue: the question is finalised with 0 points.
- A **Next clue** button reveals the next clue without a guess. Pressing it on the last clue finalises the question with 0 points (give up).
- Clue text for a clue not yet revealed must never be sent to the client.
- The interface shows the points currently available (for example "10 points available").

### 6.5 `manual` (Five in Five)

- Players have no play screen for this round type. The round card on the event home shows "Played out loud".
- The question records are prompts for the host's reference (for example "Name five kings in the Bible").
- The host enters points per player per prompt in the host console. Allowed values are multiples of `points_config.step` (5) from 0 to `points_config.max` (25).

### 6.6 General rules

- One submission per player per question. Enforced in the database.
- Players cannot go back or edit. They move forward after submitting. A returning player resumes at the first unanswered question.
- Submissions are accepted only while the round status is **open**. Late submissions are rejected on the server.
- Timed rounds accept submissions until their shared deadline, with a short server-side grace period for in-flight auto-submissions. Unanswered form questions score zero. Unanswered clue questions are finalized with zero points at timeout.
- If a round is closed with questions unanswered, those score 0.

## 7. Player experience

Mobile first. Large tap targets, all binary/choice/blank questions on one form, and minimal data use (no large images or videos, no heavy client libraries). Clue rounds preserve their progressive reveal interaction.

### 7.1 Screens

| Route | Purpose |
|---|---|
| `/login` | Google button, and email + password sign-in and sign-up |
| `/onboarding` | Choose a display name (first login only). 3 to 20 characters, unique ignoring case, letters, numbers, spaces, and `_ . -` |
| `/` | Redirects to the active event home, or shows a list of events if more than one is active |
| `/e/[eventSlug]` | Event home: running total and rank, rounds grouped by quiz with status and personal progress, link to the leaderboard |
| `/e/[eventSlug]/r/[roundId]` | Play screen for an open round |
| `/e/[eventSlug]/r/[roundId]/review` | Review after the round is closed: each question, the player's answer, the correct answer, points |
| `/e/[eventSlug]/leaderboard` | Leaderboard with tabs: Overall, then one per quiz, then one per round |

### 7.2 Event home

- Draft rounds are hidden from players.
- Open rounds show a **Play** button, and "x of y answered" if started.
- Closed rounds show the player's points and a **Review** link.
- A `manual` round shows "Played out loud" and the player's points once the host has entered them.

### 7.3 Play flow

1. Player opens an open round and sees its title, intro, and shared time remaining (if timed).
2. Binary, choice, and blank rounds show every question on one form. Players may submit before the deadline or let the form auto-submit when time expires; unanswered questions score zero.
3. Clue rounds reveal progressively and award points according to the clue used. Remaining guesses are finalized at timeout.
4. After all answers are recorded, the player sees a points summary and a link back to the event home. Correct answers remain hidden until the round is closed.
5. If the host closes the round while a player is answering, their next submit fails with a clear message ("This round has closed").

### 7.4 Leaderboard

- Columns: rank, display name, points. The signed-in player's row is highlighted.
- Rank uses competition ranking (1, 2, 2, 4). Players with equal points share a rank.
- Order within equal points: the player who reached that total first appears first (see 10.3).
- Polls every 5 seconds while the tab is visible. Pauses when hidden.
- **Display mode** (`?display=1`): large text, dark background, top 15 only, no navigation, auto-refresh. Intended for the host to share a browser tab in Google Meet.
- When the event status is `ended`, the top of the Overall tab shows the champion banner: "CCI Benin Reboot Camp Games Champion 2026" with the first-place name (or all tied names).

## 8. Host console

All routes under `/host` require host access (section 3). Server-side check on every request, not only in the UI.

| Route | Purpose |
|---|---|
| `/host` | List of events. Create event. |
| `/host/e/[slug]` | Event console: quizzes and rounds, status toggles, end event |
| `/host/r/[roundId]` | Round editor: title, intro, type-specific points config, and questions |
| `/host/r/[roundId]/scores` | Manual scoring for `manual` rounds |
| `/host/players` | Player list: search, rename, remove |

### 8.1 Round status control

- Each round has a three-state control: **Draft**, **Open**, **Closed**.
- Allowed transitions: Draft → Open, Open → Closed, Closed → Open (reopen). Open → Draft is also allowed when the round has no submissions.
- Changing to Open sets `opened_at`. Changing to Closed sets `closed_at`.
- A Draft round can be configured as untimed or 1–60 minutes (default 5). Opening or reopening starts the shared countdown from `opened_at`; the time limit is locked once the round leaves Draft.
- The console shows, for each round, how many players have submitted.
- Closing is a one-click action with a confirmation ("Players will no longer be able to submit, and answers will be revealed").

### 8.2 Question editor

One form per round type.

- **binary**: statement, correct value (Scripture / Not Scripture), optional reference shown at review (for example "Ecclesiastes 10:19").
- **choice**: prompt, 2 to 6 options, mark one as correct, optional note shown at review. **Quick-add mode** for Reboot Recall: a compact form that stays open after saving so the host can enter several questions quickly (prompt, up to 4 options, correct option, Enter to save and clear).
- **blank**: verse text with `{{1}}` placeholders, accepted answers per blank (comma-separated list), optional reference.
- **clues**: 3 clues in order, accepted answers (comma-separated), optional note.
- **manual**: prompt text only.

Editing rules:
- Questions can be reordered and deleted while the round is Draft.
- Once any submission exists for a question, the answer, options, and accepted answers become read-only. The prompt text can still be corrected (typo fixes).
- A round cannot be opened if it has zero questions (except `manual` rounds, which can open with zero questions).

### 8.3 Manual scoring (Five in Five)

- Choose a prompt, search for a player by display name, and enter points (a stepper limited to multiples of 5 up to 25).
- A table shows everyone scored so far for that prompt, editable.
- Saving writes to `manual_scores` and is reflected on the leaderboard immediately on the next poll.
- Manual scoring works whether the round is Draft, Open, or Closed.

### 8.4 Players

- Search by display name or email.
- Rename a display name (for example an inappropriate one).
- Remove a player: deletes the profile and all their submissions and manual scores, after confirmation.

### 8.5 Event controls

- Create event (title, slug).
- Create quizzes and rounds within it.
- **End event**: sets event status to `ended`, which shows the champion banner. Can be undone.

## 9. Security and integrity rules

These are requirements, not suggestions.

1. **No answers to the client before close.** Player-facing queries must select explicit columns and must never select `questions.answer`. Use separate player DTOs that omit it. Answers appear only on the review route, and only if the round is Closed.
2. **Clues are served one at a time.** The server returns clue text up to the player's `revealed` count and never more.
3. **All scoring is server-side.** The client sends only the response. The server looks up the answer, scores it, and stores the points.
4. **Every write checks, in order:** valid session, profile exists, round is open (for player writes), host access (for host writes), and validates input with Zod.
5. **One submission per player per question**, enforced by a database unique constraint, not only in code. A duplicate attempt returns a friendly error and changes nothing.
6. **Host access** requires verified email in `ADMIN_EMAILS`, checked on the server for every `/host` page, server action, and route handler.
7. **Leaderboard data is public to signed-in users** and contains only display names and points. Never include emails or user ids in leaderboard responses.
8. Light rate limiting on sign-up and answer submission (for example 30 submissions per minute per user). The unique constraint is the main protection against double-submits.
9. Cookies are `httpOnly`, `secure`, `sameSite=lax`. Use the defaults of the auth library, and confirm them.

## 10. Data model

Postgres (Neon). Use Drizzle schema files and migrations. Better Auth manages its own user, session, and account tables. `profiles.user_id` references the Better Auth user id.

### 10.1 Schema (reference DDL)

```sql
create type round_type   as enum ('binary','choice','blank','clues','manual');
create type round_status as enum ('draft','open','closed');

create table events (
  id         uuid primary key default gen_random_uuid(),
  slug       text unique not null,
  title      text not null,
  status     text not null default 'active' check (status in ('active','ended')),
  created_at timestamptz not null default now()
);

create table quizzes (
  id        uuid primary key default gen_random_uuid(),
  event_id  uuid not null references events(id) on delete cascade,
  title     text not null,
  position  int  not null default 0
);

create table rounds (
  id            uuid primary key default gen_random_uuid(),
  quiz_id       uuid not null references quizzes(id) on delete cascade,
  position      int  not null default 0,
  type          round_type not null,
  title         text not null,
  intro         text,
  status        round_status not null default 'draft',
  points_config jsonb not null,
  opened_at     timestamptz,
  closed_at     timestamptz
);

create table questions (
  id        uuid primary key default gen_random_uuid(),
  round_id  uuid not null references rounds(id) on delete cascade,
  position  int  not null default 0,
  prompt    text not null,
  data      jsonb not null default '{}',   -- type-specific content, safe to show players
  answer    jsonb,                          -- NEVER sent to players before close; null for manual
  note      text                            -- shown only at review (reference, explanation)
);

create table profiles (
  id               uuid primary key default gen_random_uuid(),
  user_id          text unique not null,    -- Better Auth user id
  display_name     text not null,
  display_name_key text unique not null,    -- lowercase of display_name, for uniqueness
  created_at       timestamptz not null default now()
);

create table submissions (
  id           uuid primary key default gen_random_uuid(),
  profile_id   uuid not null references profiles(id) on delete cascade,
  question_id  uuid not null references questions(id) on delete cascade,
  response     jsonb not null,
  is_correct   boolean not null,
  points       int not null default 0,
  clues_used   int,                         -- for 'clues' rounds
  submitted_at timestamptz not null default now(),
  unique (profile_id, question_id)
);
create index on submissions (question_id);
create index on submissions (profile_id);

create table clue_state (
  profile_id  uuid not null references profiles(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  revealed    int  not null default 1,
  guesses     jsonb not null default '[]',
  primary key (profile_id, question_id)
);

create table manual_scores (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references questions(id) on delete cascade,
  profile_id  uuid not null references profiles(id) on delete cascade,
  points      int  not null check (points between 0 and 100),
  awarded_at  timestamptz not null default now(),
  unique (question_id, profile_id)
);
```

The step and max for manual scores are enforced in application code from `points_config`. The database check is only a wide safety net.

### 10.2 JSON shapes by round type

`points_config`:

```jsonc
// binary, choice, blank
{ "correct": 10 }
// clues
{ "clues": [15, 10, 5] }
// manual
{ "max": 25, "step": 5 }
```

`questions.data` and `questions.answer`:

```jsonc
// binary
data:   {}
answer: { "value": "scripture" }            // or "not_scripture"

// choice
data:   { "options": [ { "id": "a", "text": "Matthew" }, ... ] }
answer: { "optionId": "e" }

// blank   (prompt uses {{1}}, {{2}} placeholders)
data:   { "blanks": 1 }
answer: { "blanks": [ ["want"] ] }          // accepted answers per blank

// clues
data:   { "clues": ["I was a king.", "I asked God for wisdom.", "I built the first temple in Jerusalem."] }
answer: { "accepted": ["solomon", "king solomon"] }

// manual
data:   {}
answer: null
```

`submissions.response`:

```jsonc
// binary:  { "value": "scripture" }
// choice:  { "optionId": "e" }
// blank:   { "blanks": ["want"] }
// clues:   { "guesses": ["david", "solomon"], "finalClue": 2 }
```

### 10.3 Leaderboard query

Total points per profile for an event, optionally filtered to a quiz or a round. Count submissions and manual scores from all non-draft rounds.

```sql
with scored as (
  select s.profile_id, s.points, s.submitted_at as at, r.id as round_id, r.quiz_id
  from submissions s
  join questions q on q.id = s.question_id
  join rounds    r on r.id = q.round_id
  join quizzes   z on z.id = r.quiz_id
  where z.event_id = $event and r.status <> 'draft'
  union all
  select m.profile_id, m.points, m.awarded_at, r.id, r.quiz_id
  from manual_scores m
  join questions q on q.id = m.question_id
  join rounds    r on r.id = q.round_id
  join quizzes   z on z.id = r.quiz_id
  where z.event_id = $event and r.status <> 'draft'
)
select p.display_name,
       sum(scored.points)                                   as total,
       max(scored.at) filter (where scored.points > 0)      as last_scored_at
from scored
join profiles p on p.id = scored.profile_id
group by p.id, p.display_name
order by total desc, last_scored_at asc;
```

- Players with zero points are included in the ranking, listed after players with points, ordered by display name.
- Rank is computed in application code: players with equal `total` share a rank, and the next rank skips accordingly (1, 2, 2, 4).
- Add the per-round and per-quiz filters as optional `where` clauses.

### 10.4 Caching

- Serve the leaderboard from a route handler that returns JSON with `Cache-Control: public, s-maxage=5, stale-while-revalidate=10`.
- Result: many viewers polling every 5 seconds produce about one database query per 5 seconds per leaderboard view.
- The signed-in player's own row is highlighted on the client by matching `profileId`. Do not personalise the cached response. Return display names and points only, plus an opaque rank key.

## 11. Server operations

Use Next.js Server Actions (or route handlers), each validating input with Zod.

| Operation | Caller | Behaviour |
|---|---|---|
| `setDisplayName(name)` | Player | Validates format and uniqueness (case-insensitive). Creates the profile. |
| `submitAnswer(questionId, response)` | Player | Rejects unless round is open and no prior submission. Scores on the server. Inserts a submission. Returns `{ status: 'submitted' }` or `{ status: 'correct' | 'incorrect' }` per the feedback rule. |
| `submitClueGuess(questionId, guess)` | Player | Applies rules in 6.4. Returns the next clue, or the final result. |
| `skipClue(questionId)` | Player | Reveals the next clue, or finalises with 0 on the last clue. |
| `setRoundStatus(roundId, status)` | Host | Validates the allowed transition (8.1). |
| `saveQuestion(roundId, payload)` | Host | Creates or updates. Enforces the editing rules in 8.2. |
| `reorderQuestions` / `deleteQuestion` | Host | Draft rounds only (delete also blocked if submissions exist). |
| `setManualScore(questionId, profileId, points)` | Host | Validates step and max. Upserts. |
| `renamePlayer` / `removePlayer` | Host | See 8.4. |
| `endEvent(eventId, ended)` | Host | Toggles event status. |

Feedback rule for `submitAnswer`: return `correct` or `incorrect`. Never return the correct answer. For a `blank` round, return only `correct` or `incorrect` for the whole verse, not per blank.

## 12. Technical requirements

### 12.1 Stack

- Next.js (App Router), TypeScript, React Server Components where practical.
- Neon Postgres via the serverless driver compatible with Vercel.
- Drizzle ORM and drizzle-kit migrations.
- Neon Auth: Google provider, plus email and password. Require email verification for email/password sign-ups.
- Tailwind CSS. Simple, clean, high-contrast. Use a neutral theme with a single configurable accent colour in one config location, so the CCI Benin brand colour can be dropped in later.
- Zod for validation.
- No state management library needed.

### 12.2 Environment variables

```
DATABASE_URL=             # Neon pooled connection string
DATABASE_URL_UNPOOLED=    # Neon direct connection string for schema operations
NEON_AUTH_BASE_URL=       # Neon Auth service URL
NEON_AUTH_COOKIE_SECRET=  # at least 32 characters
ADMIN_EMAILS=            # comma-separated host emails
```

Provide a `.env.example` with these keys and no values.

### 12.3 Suggested project structure

```
src/
  app/
    (auth)/login/
    onboarding/
    e/[eventSlug]/
      page.tsx
      leaderboard/
      r/[roundId]/ (play, review)
    host/
      page.tsx
      e/[slug]/
      r/[roundId]/ (editor, scores)
      players/
    api/leaderboard/[eventSlug]/route.ts
  db/
    schema.ts
    index.ts
    seed.ts
  lib/
    auth.ts
    scoring/ (binary.ts, choice.ts, blank.ts, clues.ts, normalise.ts)
    dto.ts            # player-safe question shapes (no answers)
    permissions.ts    # requireHost(), requireProfile()
  components/
    play/ (BinaryQuestion, ChoiceQuestion, BlankQuestion, CluesQuestion)
    leaderboard/
    host/
drizzle/              # migrations
```

Scoring functions are pure and unit-tested. Each takes the stored question and the player's response and returns `{ isCorrect, points }`.

### 12.4 Performance and devices

- Target: phones on mobile data in Nigeria. Keep pages light, avoid large JS bundles and images.
- Display times in Africa/Lagos.
- The play screens must work at 360px width.
- Basic accessibility: labelled inputs, visible focus, sufficient contrast, buttons usable by keyboard.

## 13. Seed data

Create `src/db/seed.ts` to load the Reboot Camp content from the games sheet. All rounds start as **Draft**.

**Event:** "CCI Benin Reboot Camp 2026", slug `reboot-camp-2026`, status `active`.

**Quiz:** "Reboot Camp Games". The host can add per-day quizzes later.

**Rounds and questions:**

1. **Reboot Recall** (`choice`, `{correct: 10}`). Intro: "Questions from the Reboot Camp sessions." No questions seeded. The host adds them in the quick-add editor.

2. **Scripture or Not** (`binary`, `{correct: 10}`)
   - "Money answereth all things." → scripture (note: Ecclesiastes 10:19)
   - "Cleanliness is next to godliness." → not_scripture
   - "The love of money is the root of all evil." → scripture (note: 1 Timothy 6:10)
   - "God helps those who help themselves." → not_scripture
   - "Pride goeth before destruction." → scripture (note: Proverbs 16:18)

3. **Who Am I?** (`clues`, `{clues: [15, 10, 5]}`)
   - Clues: "I was a king." / "I asked God for wisdom." / "I built the first temple in Jerusalem."
   - Accepted: `solomon`, `king solomon`

4. **Five in Five** (`manual`, `{max: 25, step: 5}`). Prompts:
   - "Name five books of the Bible."
   - "Name five women mentioned in the Bible."
   - "Name five people Jesus healed."
   - "Name five kings in the Bible."
   - "Name five disciples of Jesus."

5. **The Imposter** (`choice`, `{correct: 10}`). Prompt for each: "Which one is the imposter?"
   - Matthew, Mark, Luke, John, Paul → Paul
   - Peter, James, John, Andrew, Moses → Moses
   - Gold, Frankincense, Myrrh, Silver, Oil → Silver
   - Faith, Hope, Love, Patience, Sin → Sin

6. **Missing Word** (`blank`, `{correct: 10}`)
   - "The Lord is my shepherd; I shall not {{1}}." → `want`
   - "For God so loved the world that he gave his only begotten {{1}}." → `son`
   - "Faith without works is {{1}}." → `dead`
   - "Trust in the Lord with all thine {{1}}." → `heart`

Add a second seeding command that creates 5 fake players with random submissions, for testing the leaderboard. It must be clearly marked as dev only and never run in production.

## 14. Build phases and acceptance criteria

Build in order. Each phase ends with a working, committed state.

### Phase 0: Project setup
- Create the Next.js + TypeScript + Tailwind project, install Drizzle and the Neon driver, add `.env.example`, set up linting and a `README.md` with run instructions.
- **Accept:** app runs locally and connects to Neon, a trivial migration applies.

### Phase 1: Schema, auth, and host gate
- Implement the schema from 10.1 and migrations.
- Better Auth with Google and email/password. Login page. Onboarding page that creates the profile with a unique display name.
- `requireHost()` and `requireProfile()` helpers. A protected `/host` placeholder page.
- **Accept:** a new user can sign up with Google or email, picks a unique name, and is redirected to the event home. A non-host gets a 403 on `/host`. A host email with an unverified email/password account is also denied.

### Phase 2: Host console and round control
- Event, quiz, and round CRUD. Round editor for all five types. Question forms including the Reboot Recall quick-add mode. Status control with the transitions in 8.1. Editing rules from 8.2.
- Seed script from section 13.
- **Accept:** the host can create a round, add questions, set it Open and Closed. The seeded event loads with all six games in Draft.

### Phase 3: Player play for binary and choice
- Event home (7.2), whole-round form, shared timer, atomic-style `submitRoundAnswers`, timeout submission, feedback rule, "round closed" handling.
- Player DTOs that exclude answers.
- **Accept:** a player can play Scripture or Not and The Imposter end to end. The form shows all questions; a timed round starts when opened and auto-submits at timeout. Duplicate submission is rejected. Submitting to a non-open or expired round is rejected server-side. Network response contains no answer data (verify in browser dev tools).

### Phase 4: Blank and clues
- Normalisation and scoring for `blank`. Clue state, `submitClueGuess`, `skipClue`, the progressive clue play screen, and timeout finalization.
- **Accept:** Missing Word awards 10 only if every blank is correct. Who Am I? awards 15, 10, 5 correctly, 0 after failing clue 3. Reloading the page never reveals a later clue than the player has earned. Unrevealed clue text never appears in network responses.

### Phase 5: Manual scoring
- Host scoring page for `manual` rounds with player search and a stepper limited to 0 to 25 in steps of 5.
- **Accept:** scores save, are editable, and appear on the leaderboard.

### Phase 6: Leaderboard
- Leaderboard API with the query in 10.3 and caching headers in 10.4. Leaderboard page with Overall, quiz, and round tabs, polling every 5 seconds, display mode, and champion banner when the event has ended.
- **Accept:** ranks and tie-breaks match 7.4. Display mode renders legibly at 1080p. Polling pauses in a hidden tab. Ending the event shows the banner.

### Phase 7: Review pages and host players page
- Review route (only for Closed rounds). Host players list, rename, remove.
- **Accept:** review is blocked (404 or redirect) for Open or Draft rounds. After close, the player sees their answer, the correct answer, any note, and their points.

### Phase 8: Hardening and deploy
- Rate limiting, error pages, empty states, mobile checks at 360px, accessibility pass.
- Deploy to Vercel with the production environment variables and a production Neon database. Add the Vercel domain to Google OAuth redirect URIs.
- **Accept:** the full test checklist in section 15 passes on the deployed URL.

## 15. Test checklist

Unit tests (scoring and normalisation):
- `blank`: case differences, extra spaces, punctuation, multiple accepted answers, multiple blanks (all must match).
- `clues`: correct on clue 1, 2, 3; wrong on all three; skip on each clue.
- Leaderboard ranking: ties share a rank, tie-break by earliest total, zero-point players listed last.

Manual and integration checks:
1. Player cannot open a Draft or Closed round to play.
2. Player cannot submit after the host closes the round (even if the page was left open).
3. Submitting the same question twice (including two tabs at once) records only one submission.
4. No correct answers appear in any network response before close.
5. A non-host cannot reach any `/host` page or call a host action directly.
6. Email/password account using a host email, without verification, is denied host access.
7. Display names are unique ignoring case. Host rename works.
8. Leaderboard reflects a new submission within about 10 seconds.
9. Manual score for Five in Five appears on the Overall board.
10. A hidden leaderboard tab pauses polling and refreshes when visible.
11. Timed whole-round form auto-submits filled answers; unanswered questions receive zero.
12. Full run-through on a phone at 360px width.

## 16. Out of scope for version 1, possible later

- Host-paced live mode with a shared question screen.
- Time-based scoring bonuses.
- Teams.
- Image or audio questions.
- CSV export of results.
- Branding theme using CCI Benin colours and logo.
- Per-day automatic opening and closing of rounds on a schedule.

## 17. Open items for the owner

- CCI Benin brand colours and logo (for the theme).
- Final list of host emails for `ADMIN_EMAILS`.
- Production domain name for the app.
- Whether the Reboot Recall questions will be written ahead of time or entered live (the editor supports both).