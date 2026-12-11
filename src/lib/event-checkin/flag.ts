/**
 * Event check-in screens follow the server's own switch (PR #479: HARVEST_EVENT_CHECKINS=1, with Events on), so the screens and the
 * check-in routes turn on together and never call routes that answer 404. Read on the server and passed to the screens as a prop; off by default.
 */
export function eventCheckInEnabled(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_EVENT_CHECKINS === "1";
}
