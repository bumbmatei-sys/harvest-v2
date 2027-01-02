"use client";
/**
 * One money entry sent from a window that closes (docs/plans/done-twice.md). One opening of the window, one key: a retry is the same record, and other
 * words under it are refused. What was sent without an answer is remembered by its words while the page is open, also after its window is gone: entered
 * again, it is asked about before it is recorded a second time.
 */
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRequest, type RequestResult } from "@/hooks/use-request";
import { readAgainIfReachable } from "@/hooks/use-once";
import { entryTimeLimit } from "@/lib/time-limit";

const unanswered = new Map<string, symbol>();
const newOpening = () => ({ id: Symbol(), key: crypto.randomUUID(), lost: false, held: false });

export function useEntrySend() {
  const request = useRequest(), errors = useTranslations("SaveAnswer");
  const opening = useRef(newOpening());
  const [asking, setAsking] = useState<((yes: boolean) => void) | null>(null);
  /** `PATCH` is a change to a record that is there: it is never asked about and never remembered. */
  async function send<T>(url: string, body: unknown, method: "POST" | "PATCH" = "POST"): Promise<RequestResult<T>> {
    const now = opening.current, content = method === "POST" ? JSON.stringify([url, body]) : "", sent = unanswered.get(content);
    now.held = false;
    if (sent && sent !== now.id) {
      const yes = await new Promise<boolean>((resolve) => setAsking(() => resolve));
      setAsking(null);
      if (!yes) { now.held = true; return { ok: false, status: 0, error: "" }; }
    }
    const result = await request<T>(url, { method, body, limit: entryTimeLimit, ...(method === "POST" ? { headers: { "Idempotency-Key": now.key } } : {}) });
    if (!result.ok && (result.status === 0 || result.status >= 500)) {
      now.lost = true;
      if (content) unanswered.set(content, now.id);
      return content ? { ...result, error: errors("maybeSavedSafe") } : result;
    }
    // Only a success settles it: a refusal of a later press says nothing about what the lost one saved. After a lost answer, a conflict is about that.
    if (result.ok) unanswered.delete(content);
    return !result.ok && result.status === 409 && now.lost ? { ...result, error: errors("alreadySavedWithOtherDetails") } : result;
  }
  const renew = () => { opening.current = newOpening(); };
  return {
    send, asking,
    /** Cancel was pressed at the question: the window stays as it was. Told once: the next press is its own, also one stopped before it is sent. */
    held: () => { const was = opening.current.held; opening.current.held = false; return was; },
    /** The entry was saved: the next one has its own key. */
    renew,
    /** The window is closed without a save. The list is read again only after a lost answer, and only when the server answers now. */
    closed(reload?: () => void) {
      const { lost } = opening.current;
      renew();
      if (lost && reload) void readAgainIfReachable(reload);
    },
  };
}
