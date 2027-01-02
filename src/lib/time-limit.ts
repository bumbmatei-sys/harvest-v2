/**
 * A save that never gets an answer ends: the signal goes off after `limit`, and the screen says what it knows. `setTimeout`, not `AbortSignal.timeout`,
 * so a test can move the clock. Call `done` when the answer is in.
 */
export function timeLimit(limit: number) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), limit);
  return { signal: stop.signal, done: () => clearTimeout(timer) };
}
/** One money entry. */
export const entryTimeLimit = 30_000;
/** A mail, whose files travel with it. */
export const mailTimeLimit = 90_000;
