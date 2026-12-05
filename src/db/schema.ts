import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const roundType = pgEnum("round_type", ["binary", "choice", "blank", "clues", "manual"]);
export const roundStatus = pgEnum("round_status", ["draft", "open", "closed"]);

export const events = pgTable("events", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  status: text("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const quizzes = pgTable("quizzes", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  position: integer("position").notNull().default(0),
});

export const rounds = pgTable("rounds", {
  id: uuid("id").defaultRandom().primaryKey(),
  quizId: uuid("quiz_id").notNull().references(() => quizzes.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  type: roundType("type").notNull(),
  title: text("title").notNull(),
  intro: text("intro"),
  status: roundStatus("status").notNull().default("draft"),
  pointsConfig: jsonb("points_config").notNull(),
  durationSeconds: integer("duration_seconds"),
  openedAt: timestamp("opened_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
});

export const questions = pgTable("questions", {
  id: uuid("id").defaultRandom().primaryKey(),
  roundId: uuid("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(0),
  prompt: text("prompt").notNull(),
  data: jsonb("data").notNull().default({}),
  answer: jsonb("answer"),
  note: text("note"),
});

export const profiles = pgTable("profiles", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().unique(),
  displayName: text("display_name").notNull(),
  displayNameKey: text("display_name_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("profiles_display_name_key_idx").on(table.displayNameKey),
]);

export const submissions = pgTable("submissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  response: jsonb("response").notNull(),
  isCorrect: boolean("is_correct").notNull(),
  points: integer("points").notNull().default(0),
  cluesUsed: integer("clues_used"),
  submittedAt: timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("submissions_profile_question_idx").on(table.profileId, table.questionId),
]);

export const clueState = pgTable("clue_state", {
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  revealed: integer("revealed").notNull().default(1),
  guesses: jsonb("guesses").notNull().default([]),
}, (table) => [
  primaryKey({ columns: [table.profileId, table.questionId] }),
]);

export const manualScores = pgTable("manual_scores", {
  id: uuid("id").defaultRandom().primaryKey(),
  questionId: uuid("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  points: integer("points").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("manual_scores_question_profile_idx").on(table.questionId, table.profileId),
]);

export const eventBonusPoints = pgTable("event_bonus_points", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  points: integer("points").notNull(),
  reason: text("reason").notNull(),
  awardedAt: timestamp("awarded_at", { withTimezone: true }).notNull().defaultNow(),
});

