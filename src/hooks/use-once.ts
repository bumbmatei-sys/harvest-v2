"use client";
/**
 * One form, saved once (docs/plans/done-twice.md). A key belongs to what is sent: pressing again with the same content after a lost answer gets the first
 * record, and content that differs takes a key of its own, so a box that stays on the page can always save the next thing. A yes forgets them all. After a lost answer the screen says it may already be saved (`Errors.maybeSavedSafe`), and `closed` loads the list behind again.
 */
import { useCallback, useRef } from "react";

export function useOnce() {
  const sent = useRef(new Map<string, string>()), lost = useRef(false);
  const key = useCallback((content: unknown) => {
    const written = JSON.stringify(content);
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
  /** The form is closed: what may have been saved is read again. */
  const closed = useCallback((reload: () => void) => {
    if (!lost.current) return;
    lost.current = false; sent.current.clear();
    reload();
  }, []);
  return { key, answered, closed };
}
