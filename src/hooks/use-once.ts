"use client";
/**
 * One form, saved once (docs/plans/done-twice.md). `key()` is one key per opening, sent with every press until the server says yes: pressing again after a lost
 * answer gets the first record, and a changed retry is refused, so a corrected amount is never a second gift. A box that stays on the page passes what it
 * sends, `key(content)`: the same words keep their key, other words take their own, so the next note or document can always be saved. After a lost answer the screen says it may already be saved (`SaveAnswer.maybeSavedSafe`), and `closed` loads the list behind again.
 */
import { useCallback, useRef } from "react";
import { whoIsSignedIn } from "@/lib/session-held";

/**
 * Reads the screen again after a save that got no answer, but only when the server answers now. With no connection a re-read turns into loading the whole
 * page, which fails and takes what was typed with it.
 */
export async function readAgainIfReachable(read: () => void) {
  if ((await whoIsSignedIn()).kind === "in") read();
}

export function useOnce() {
  const sent = useRef(new Map<string, string>()), lost = useRef(false);
  const key = useCallback((content?: unknown) => {
    const written = content === undefined ? "" : JSON.stringify(content);
    let id = sent.current.get(written);
    if (!id) sent.current.set(written, id = crypto.randomUUID());
    return id;
  }, []);
  /** Told how a save ended; true when no usable answer came back. */
  const answered = useCallback((result: { ok: boolean; status?: number }) => {
    if (result.ok) { sent.current.clear(); lost.current = false; return false; }
    const gone = result.status === 0 || (result.status ?? 0) >= 500;
    lost.current ||= gone;
    return gone;
  }, []);
  /** The form is closed: its keys are done with, whether or not the save's end was told, and what may have been saved is read again. */
  const closed = useCallback((reload: () => void) => {
    sent.current.clear();
    if (!lost.current) return;
    lost.current = false;
    void readAgainIfReachable(reload);
  }, []);
  /** An earlier press went unanswered: a refusal now may be about what that one saved. */
  const unanswered = useCallback(() => lost.current, []);
  return { key, answered, closed, unanswered };
}
