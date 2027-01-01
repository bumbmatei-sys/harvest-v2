"use client";

import { useCallback, useRef, useState } from "react";
import { useOnce } from "@/hooks/use-once";
import { useTranslations } from "next-intl";
import { Pin } from "lucide-react";
import { ChatComposer, emptyChatDraft, type ChatDraft } from "@/components/communities/chat/chat-composer";
import { LiveMessageNotice, MessageList } from "@/components/communities/chat/message-list";
import { ReportDialog } from "@/components/communities/report-dialog";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { Skeleton } from "@/components/ui/skeleton";
import { useCrmRequest } from "@/components/crm/request";
import { usePolling } from "@/hooks/use-polling";
import type { LiveState } from "@/lib/community-live";

/** The member comment shape the Live poll returns (L3): no author ids, client ids or staff data. */
export type LiveCommentItem = { id: string; seq: string; rev: string } & ({ state: "removed" } | {
  state: "visible" | "held" | "hidden"; body: string; authorName: string | null; mine: boolean; createdAt: string; pinnedAt: string | null;
});
type Page = { eventState: LiveState; cursor: string; comments: LiveCommentItem[]; hasMore: boolean };
type Shown = Extract<LiveCommentItem, { body: string }>;

const bySeq = (a: { seq: string }, b: { seq: string }) => (BigInt(a.seq) < BigInt(b.seq) ? -1 : BigInt(a.seq) > BigInt(b.seq) ? 1 : 0);

/**
 * Live comments: the community chat's scrolling list, bubbles and composer (chat-app derived, reused) fed by the L3 cursor poll. The poll runs every few
 * seconds only while the stream is live and the tab is visible; otherwise the history is read once. Posting is plain text up to 300 characters; the
 * server decides what is held. Members can report someone else's visible comment; hosts moderate in the control room.
 */
export function LiveComments({ slug, eventId, state, commentsMode, onState }: {
  slug: string; eventId: string; state: LiveState; commentsMode: "open" | "held" | "off"; onState?: (state: LiveState) => void;
}) {
  const t = useTranslations("CommunityLive.comments"), request = useCrmRequest();
  const endpoint = `/api/communities/${slug}/live/${eventId}/comments`;
  const [items, setItems] = useState<Map<string, LiveCommentItem>>(() => new Map());
  const [loaded, setLoaded] = useState(false), [stopped, setStopped] = useState(false);
  const [eventState, setEventState] = useState<LiveState>(state);
  const [draft, setDraft] = useState<ChatDraft>(emptyChatDraft), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const cursor = useRef("0");
  const [latest, setLatest] = useState<{ id: string; name: string }>();

  const merge = useCallback((page: Page) => {
    setItems((current) => {
      const next = new Map(current);
      for (const item of page.comments) next.set(item.id, item);
      return next;
    });
    const newest = page.comments.filter((item): item is Shown => item.state === "visible" && !item.mine).at(-1);
    if (newest) setLatest({ id: newest.id, name: newest.authorName || t("member") });
    cursor.current = page.cursor;
    setEventState(page.eventState);
    onState?.(page.eventState);
    setLoaded(true);
  }, [onState, t]);

  const refresh = usePolling({
    resource: stopped ? null : endpoint,
    // Every few seconds while live; a scheduled stream is checked slowly so the page notices it starting.
    mode: eventState === "live" ? "active" : "rail",
    poll: async (signal) => {
      const response = await fetch(`${endpoint}?since=${cursor.current}`, { signal, cache: "no-store" });
      let more = false;
      if (response.ok) {
        const page = (await response.json()) as Page;
        if (!signal.aborted) merge(page);
        more = page.hasMore;
        // After the stream the history is read once (and each further page); nothing new can arrive.
        if (page.eventState !== "live" && page.eventState !== "scheduled" && !page.hasMore) setStopped(true);
      }
      return { status: response.status, headers: response.headers, activity: true, more };
    },
    onStop: () => setStopped(true),
  });

  // One id for one written comment, until the server says yes: the server keeps one comment per id (done-twice).
  const once = useOnce(), errors = useTranslations("SaveAnswer");
  async function send() {
    setBusy(true); setError("");
    const result = await request<{ comment: LiveCommentItem }>(endpoint, { method: "POST", body: { clientId: once.key(draft.text.trim()), body: draft.text.trim() } });
    setBusy(false);
    if (!result.ok) { const lost = once.answered(result); setError(lost ? errors("maybeSavedSafe") : result.status === 429 ? t("slowDown") : result.error); if (lost) refresh(); return; }
    once.answered(result); setItems((current) => new Map(current).set(result.data.comment.id, result.data.comment));
    setDraft(emptyChatDraft);
    refresh();
  }

  const list = [...items.values()].sort(bySeq);
  const shown = list.filter((item): item is Shown => item.state !== "removed" && (item.state === "visible" || item.mine));
  const pinned = shown.filter((item) => item.pinnedAt && item.state === "visible").sort((a, b) => (a.pinnedAt! < b.pinnedAt! ? 1 : -1))[0];
  const canPost = eventState === "live" && commentsMode !== "off";

  const row = (item: Shown) => {
    const name = item.authorName?.trim() || t("member");
    return <MessageScrollerItem key={item.id} messageId={item.id}>
      <article className="flex w-full min-w-0 items-start gap-2.5" data-live-comment={item.state}>
        <span className="flex size-9 shrink-0 items-center justify-center"><UserAvatar colored name={name} /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="truncate">{name}</span>{item.state === "held" && <Badge variant="outline">{t("held")}</Badge>}</p>
          <p className="text-[15px] break-words whitespace-pre-wrap">{item.body}</p>
        </div>
        {!item.mine && item.state === "visible" && <ReportDialog slug={slug} targetType="message" targetId={item.id} name={name} live={{ eventId }} compact />}
      </article>
    </MessageScrollerItem>;
  };

  return <section aria-labelledby={`live-comments-${eventId}`} /* The round field of the drawing: the composer's own phone colours are read from these, on a page outside the community phone theme. */
    className="flex min-h-[18rem] flex-1 [--cp-btn:var(--primary)] [--cp-on-accent:var(--primary-foreground)] [&_[data-cp-composer]]:static! [&_[data-cp-composer]]:mx-0! [&_[data-cp-composer]]:max-w-none! [&_[data-cp-composer]]:pt-2! [&_[data-cp-composer]]:mb-[calc(12px+env(safe-area-inset-bottom))]! [&_[data-cp-send]]:self-center! [&_[data-cp-send]]:my-0! [&_[data-cp-send]:disabled]:opacity-50! [&_[data-cp-send]:disabled::before]:opacity-45! [--cp-card:var(--card)] [--cp-composer-line:var(--border)] [--cp-ink:var(--foreground)] [--cp-shadow-composer:0_2px_10px_rgb(0_0_0/0.07)] [&_[data-cp-composer]]:px-0 [&_[data-cp-pill]]:rounded-full [&_[data-cp-pill]]:border! [&_[data-cp-pill]]:border-border! [&_[data-cp-pill]]:bg-card! [&_[data-cp-pill]]:shadow-soft! min-w-0 flex-col lg:h-[calc(100dvh-18rem)] lg:min-h-[24rem] lg:flex-none" data-live-comments="">
    <h2 id={`live-comments-${eventId}`} className="sr-only">{t("title")}</h2>
    {pinned && <div className="flex shrink-0 items-start gap-2 border-b px-3 py-2 text-sm" role="region" aria-label={t("pinned")} data-live-pinned="">
      <Pin className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><p className="min-w-0 break-words"><span className="font-medium">{t("by", { name: pinned.authorName || t("member") })} </span>{pinned.body}</p>
    </div>}
    <MessageList label={t("title")} className="min-h-0 flex-1" onLatest={<LiveMessageNotice latest={latest} enabled={eventState === "live"} />}>
      {!loaded ? <div className="flex flex-col gap-3" data-live-comments-loading="">
        <p className="sr-only" role="status">{t("loading")}</p>
        {[0, 1, 2].map((row) => <div key={row} aria-hidden="true" className="flex items-center gap-2.5"><Skeleton className="size-9 rounded-full" /><div className="flex-1 space-y-1.5"><Skeleton className="h-3 w-20" /><Skeleton className="h-4 w-3/4" /></div></div>)}
      </div>
        : !shown.length && <p className="text-sm text-muted-foreground">{t("empty")}</p>}
      {shown.map(row)}
    </MessageList>
    {error && <Alert variant="destructive" role="alert" className="mx-3 w-auto md:mx-0"><AlertDescription>{error}</AlertDescription></Alert>}
    {canPost
      ? <ChatComposer draft={draft} onChange={setDraft} onSend={() => void send()} busy={busy} blocked={false} members={[]} mentionable={false} label={t("add")} maxLength={300} />
      : <p className="shrink-0 px-3 py-3 text-sm text-muted-foreground md:px-0">{t(eventState === "live" ? "off" : eventState === "scheduled" ? "notYet" : "closed")}</p>}
  </section>;
}
