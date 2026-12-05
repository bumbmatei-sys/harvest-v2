"use client";
import { useCallback, useEffect, useState } from "react";
import { useDocsCall, type Person } from "@/components/docs/docs-api";
import type { Thread } from "@/server/docs-comments";

export type CommentTab = "open" | "assigned" | "resolved";
export type NewComment = { body: string; mentions: string[]; parentId?: string; quote?: string; assigneeId?: string | null };

/** The open page's comment threads and the people who can be mentioned or assigned, with the existing comment routes (one source for the desktop panel and the phone sheet). */
export function useComments(tenantId: string, docId: string, pageId: string) {
  const call = useDocsCall(tenantId, docId);
  const [threads, setThreads] = useState<Thread[]>([]), [people, setPeople] = useState<Person[]>([]), [error, setError] = useState(""), [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => { const r = await call<{ threads: Thread[]; people: Person[] }>("GET", `/comments?pageId=${pageId}`); if (r.ok) { setThreads(r.data.threads); setPeople(r.data.people); } else setError(r.error); setLoaded(true); }, [call, pageId]);
  useEffect(() => { let live = true; call<{ threads: Thread[]; people: Person[] }>("GET", `/comments?pageId=${pageId}`).then((r) => { if (!live) return; if (r.ok) { setThreads(r.data.threads); setPeople(r.data.people); } else setError(r.error); setLoaded(true); }); return () => { live = false; }; }, [call, pageId]);
  /** Returns true when the comment was saved. */
  async function send(input: NewComment) {
    setError("");
    const r = await call("POST", "/comments", { pageId, body: input.body, mentions: input.mentions, ...(input.parentId ? { parentId: input.parentId } : { quote: input.quote || undefined, assigneeId: input.assigneeId || null }) });
    if (!r.ok) { setError(r.error); return false; }
    void load(); return true;
  }
  async function patch(id: string, body: unknown) { const r = await call("PATCH", `/comments/${id}`, body); if (!r.ok) setError(r.error); void load(); }
  async function remove(id: string) { const r = await call("DELETE", `/comments/${id}`); if (!r.ok) setError(r.error); void load(); }
  const shown = (tab: CommentTab, userId: string) => threads.filter((th) => tab === "resolved" ? th.status === "resolved" : th.status === "open" && (tab === "open" || th.assigneeId === userId));
  return { threads, people, error, setError, loaded, load, send, patch, remove, shown };
}
