"use client";
import { authClient } from "@/lib/auth-client";
import { deleteCheckInDevice, waitingCheckInCount } from "@/lib/event-checkin/idb-store";

/** Asks whether to sign out while `count` check-ins are still on this device; true signs out. Registered by SignOutConfirmHost (root layout). */
export type SignOutQuestion = (count: number) => Promise<boolean>;
let question: SignOutQuestion | null = null;
export function registerSignOutQuestion(ask: SignOutQuestion | null) { question = ask; }

/**
 * The one sign-out for every screen. When check-ins are still waiting to send it first asks (founder decision, 10 Dec 2026:
 * "N check-ins haven't been sent yet. Sign out anyway?"); Cancel returns null and nothing changes. Otherwise it deletes what this
 * device holds for the signed-in person (the sealed check-in queue and its key), then ends the session; the store is deleted even if
 * the sign-out call then fails, so nothing of one person stays behind for the next. Returns the auth client's answer unchanged.
 */
export async function signOut(end: () => ReturnType<typeof authClient.signOut> = () => authClient.signOut(),
  options: { count?: () => Promise<number>; ask?: SignOutQuestion | null } = {}) {
  const waiting = await (options.count ?? waitingCheckInCount)();
  const ask = options.ask === undefined ? question : options.ask;
  if (waiting > 0 && ask && !(await ask(waiting))) return null;
  await deleteCheckInDevice();
  return end();
}
