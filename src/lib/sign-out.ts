"use client";
import { authClient } from "@/lib/auth-client";
import { deleteCheckInDevice, waitingCheckInCount } from "@/lib/event-checkin/idb-store";
import { deleteOfflineFiles } from "@/lib/offline-files";
import { deleteBibleDeviceData } from "@/lib/bible/device-store";
import { forgetNotices } from "@/lib/notice-cache";
import { forgetRemembered } from "@/lib/scroll-memory";
import { noteDraftKey } from "@/lib/note-draft";
import { firstRunKey } from "@/lib/first-run-storage";
import { forgetAllDrafts } from "@/lib/quick-drafts";
import { forgetMinistryNames, forgetUnsavedWork } from "@/lib/sign-out-keys";

/** Asks whether to sign out while `count` check-ins are still on this device; true signs out. Registered by SignOutConfirmHost (root layout). */
export type SignOutQuestion = (count: number) => Promise<boolean>;
let question: SignOutQuestion | null = null;
export function registerSignOutQuestion(ask: SignOutQuestion | null) { question = ask; }

/**
 * The one sign-out for every screen. When check-ins are still waiting to send it first asks (founder decision, 10 Dec 2026:
 * "N check-ins haven't been sent yet. Sign out anyway?"); Cancel returns null and nothing changes. Then it ends the session, and only when
 * that succeeded deletes what this device holds for the person (the sealed check-in queue and its key, the Library's offline copies and the Bible's saved verses): a failed sign-out (offline, server
 * error) leaves them signed in with their unsent check-ins. `force` deletes even then, for screens that send the person to sign in again
 * whatever the answer. `end` may be another session ending (Sign out everywhere revokes every session). Returns the auth client's answer
 * unchanged; a thrown error is passed on.
 */
export async function signOut<R extends { error: unknown } = Awaited<ReturnType<typeof authClient.signOut>>>(
  end: () => Promise<R> = () => authClient.signOut() as Promise<unknown> as Promise<R>,
  options: { count?: () => Promise<number>; ask?: SignOutQuestion | null; force?: boolean } = {}): Promise<R | null> {
  const waiting = await (options.count ?? waitingCheckInCount)();
  const ask = options.ask === undefined ? question : options.ask;
  if (waiting > 0 && ask && !(await ask(waiting))) return null;
  let result: R;
  const forget = async () => { await deleteCheckInDevice(); await deleteOfflineFiles(); deleteBibleDeviceData(); forgetAllDrafts(); forgetNotices(); try { forgetUnsavedWork(window.localStorage); } catch { /* no window or blocked storage */ } try { window.sessionStorage.removeItem(noteDraftKey); window.sessionStorage.removeItem(firstRunKey); forgetMinistryNames(window.sessionStorage); } catch { /* no window or blocked storage */ } forgetRemembered(typeof window === "undefined" ? undefined : window.sessionStorage); try { forgetRemembered(typeof window === "undefined" ? undefined : window.localStorage); } catch { /* blocked storage */ } };
  try { result = await end(); } catch (error) { if (options.force) await forget(); throw error; }
  if (!result.error || options.force) await forget();
  return result;
}
