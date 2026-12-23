// Community Live screens: pure choices shared by the member page and its tests (no fetch, no rendering).
import type { LiveState } from "./community-live";

/** States a member can open: drafts and cancelled streams never reach the member page. */
export const memberLiveStates: readonly LiveState[] = ["scheduled", "live", "ended", "replay"];

/** The stream a member lands on: one that is live, else the next scheduled one, else the latest replay or ended stream. Events arrive by start time. */
export function defaultLiveEvent<T extends { state: LiveState }>(events: readonly T[]): T | null {
  return events.find((event) => event.state === "live") ?? events.find((event) => event.state === "scheduled")
    ?? events.filter((event) => event.state === "replay" || event.state === "ended").at(-1) ?? null;
}

/** Which control-room lifecycle buttons a manager sees. An ended stream is never started again (founder, 10 Dec 2026): a new event is scheduled instead. */
export function liveControlActions(state: LiveState): ("start" | "end" | "replay")[] {
  return state === "scheduled" ? ["start"] : state === "live" ? ["end"] : state === "ended" ? ["replay"] : state === "replay" ? ["end"] : [];
}

/** `datetime-local` value (the viewer's clock) for an ISO instant, and back. */
export function toLocalInput(iso: string) {
  const date = new Date(iso), pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function fromLocalInput(value: string): string | null {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

/** A community address from its name, with a few random characters so two "Youth" communities never collide. */
export function createSlug(name: string, suffix = Math.random().toString(36).slice(2, 8)): string {
  const base = name.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "community"}-${suffix}`;
}
