"use client";
import { authClient } from "@/lib/auth-client";
import { deleteCheckInDevice, waitingCheckInCount } from "@/lib/event-checkin/idb-store";
import { deleteOfflineFiles } from "@/lib/offline-files";
import { deleteBibleDeviceData } from "@/lib/bible/device-store";
import { forgetNotices } from "@/lib/notice-cache";
import { forgetAllDrafts } from "@/lib/quick-drafts";
import { forgetStored } from "@/lib/sign-out-keys";
import { hasUnpublished } from "@/components/catalog/unpublished-sales";
import { pagePerson } from "@/lib/session-held";

/** Asks whether to sign out while `count` check-ins are still on this device (0: while changes are not published); true signs out. Registered by SignOutConfirmHost (root layout). */
export type SignOutQuestion = (count: number) => Promise<boolean>;
let question: SignOutQuestion | null = null;
export function registerSignOutQuestion(ask: SignOutQuestion | null) { question = ask; }

/** Everything this device holds for the person who was signed in: at sign-out, and when the account is deleted. */
export async function forgetThisDevice() {
  await deleteCheckInDevice(); await deleteOfflineFiles(); deleteBibleDeviceData(); forgetAllDrafts(); forgetNotices(); forgetStored();
}

/**
 * The one sign-out for every screen. It asks before removing changes that are not published. When check-ins are still waiting to send it first asks (founder decision, 10 Dec 2026:
 * "N check-ins haven't been sent yet. Sign out anyway?"); Cancel returns null and nothing changes. Then it ends the session, and only when
 * that succeeded deletes what this device holds for the person (the sealed check-in queue and its key, the Library's offline copies and the Bible's saved verses): a failed sign-out (offline, server
 * error) leaves them signed in with their unsent check-ins. `force` deletes even then, for screens that send the person to sign in again
 * whatever the answer. `end` may be another session ending (Sign out everywhere revokes every session). Returns the auth client's answer
 * unchanged; a thrown error is passed on.
 */
export async function signOut<R extends { error: unknown } = Awaited<ReturnType<typeof authClient.signOut>>>(
  end: () => Promise<R> = () => authClient.signOut() as Promise<unknown> as Promise<R>,
  options: { count?: () => Promise<number>; unpublished?: () => boolean; ask?: SignOutQuestion | null; force?: boolean } = {}): Promise<R | null> {
  const waiting = await (options.count ?? waitingCheckInCount)();
  const ask = options.ask === undefined ? question : options.ask;
  if (waiting > 0 && ask && !(await ask(waiting))) return null;
  // Words not published yet live only on this device and go with the sign-out.
  if ((options.unpublished ?? (() => hasUnpublished(pagePerson())))() && ask && !(await ask(0))) return null;
  let result: R;
  try { result = await end(); } catch (error) { if (options.force) await forgetThisDevice(); throw error; }
  if (!result.error || options.force) await forgetThisDevice();
  return result;
}
