export const ROUND_SUBMISSION_GRACE_MS = 10_000;

export function getRoundDeadline(openedAt: Date | null, durationSeconds: number | null) {
  if (durationSeconds === null) return null;
  if (!openedAt || !Number.isInteger(durationSeconds) || durationSeconds < 1) {
    throw new Error("Timed rounds require a valid open time and positive duration.");
  }
  return openedAt.getTime() + durationSeconds * 1000;
}

export function getRemainingSeconds(deadline: number | null, now = Date.now()) {
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function canSubmitBeforeDeadline(deadline: number | null, now = Date.now()) {
  return deadline === null || now <= deadline + ROUND_SUBMISSION_GRACE_MS;
}
