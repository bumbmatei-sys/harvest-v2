/** A newsletter that has not started is not sent more than this long after its time (the worker's claim, migration 0337, holds the same rule). */
export const newsletterLateMs = 24 * 60 * 60 * 1000;

/** True for a scheduled newsletter that will never go unless its time is changed. A send that has started ("sending") is never late. */
export const newsletterMissed = (state: string, scheduledAt: Date | string | null | undefined, now = Date.now()) =>
  state === "scheduled" && !!scheduledAt && new Date(scheduledAt).getTime() <= now - newsletterLateMs;
