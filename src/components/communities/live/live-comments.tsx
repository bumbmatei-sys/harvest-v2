"use client";

import { useCallback, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { Pin } from "lucide-react";
import { ChatComposer, emptyChatDraft, type ChatDraft } from "@/components/communities/chat/chat-composer";
import { LiveMessageNotice, MessageList } from "@/components/communities/chat/message-list";
import { ReportDialog } from "@/components/communities/report-dialog";
import UserAvatar from "@/components/user-avatar";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { MessageScrollerItem } from "@/components/ui/message-scroller";
import { useCrmRequest } from "@/components/crm/request";
import { usePolling } from "@/hooks/use-polling";
import type { LiveState } from "@/lib/community-live";
import { cn } from "@/lib/utils";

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
  const t = useTranslations("CommunityLive.comments"), moment = useMoment(), request = useCrmRequest();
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

  async function send() {
    setBusy(true); setError("");
    const result = await request<{ comment: LiveCommentItem }>(endpoint, { method: "POST", body: { clientId: crypto.randomUUID(), body: draft.text.trim() } });
    setBusy(false);
    if (!result.ok) { setError(result.status === 429 ? t("slowDown") : result.error); return; }
    setItems((current) => new Map(current).set(result.data.comment.id, result.data.comment));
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
      <article className={cn("flex w-full min-w-0 gap-2.5", item.mine && "flex-row-reverse")} data-live-comment={item.state}>
        {!item.mine && <span className="mt-0.5 flex size-11 shrink-0 items-start justify-center"><UserAvatar name={name} /></span>}
        <div className={cn("flex min-w-0 max-w-[min(85%,42rem)] flex-1 flex-col gap-1", item.mine ? "items-end" : "items-start")}>
          {!item.mine && <span className="text-xs font-medium">{name}</span>}
          <Bubble align={item.mine ? "end" : "start"} variant={item.mine ? "default" : "muted"} className="max-w-full">
            <BubbleContent className="whitespace-pre-wrap break-words">{item.body}</BubbleContent>
          </Bubble>
          <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums", item.mine && "justify-end")}>
            <time dateTime={item.createdAt}>{moment(new Date(item.createdAt), { timeStyle: "short" })}</time>
            {item.state === "held" && <Badge variant="outline">{t("held")}</Badge>}
            {!item.mine && item.state === "visible" && <ReportDialog slug={slug} targetType="message" targetId={item.id} name={name} live={{ eventId }} compact />}
          </div>
        </div>
      </article>
    </MessageScrollerItem>;
  };

  return <section aria-labelledby={`live-comments-${eventId}`} className="flex h-[28rem] min-h-0 min-w-0 flex-col lg:h-[calc(100dvh-14rem)] lg:min-h-[28rem]" data-live-comments="">
    <h2 id={`live-comments-${eventId}`} className="sr-only">{t("title")}</h2>
    {pinned && <div className="flex shrink-0 items-start gap-2 border-b px-3 py-2 text-sm" role="region" aria-label={t("pinned")} data-live-pinned="">
      <Pin className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><p className="min-w-0 break-words"><span className="font-medium">{t("by", { name: pinned.authorName || t("member") })} </span>{pinned.body}</p>
    </div>}
    <MessageList label={t("title")} className="min-h-0 flex-1" onLatest={<LiveMessageNotice latest={latest} enabled={eventState === "live"} />}>
      {!loaded ? <p className="text-sm text-muted-foreground" role="status">{t("loading")}</p>
        : !shown.length && <p className="text-sm text-muted-foreground">{t("empty")}</p>}
      {shown.map(row)}
    </MessageList>
    {error && <Alert variant="destructive" role="alert" className="mx-3 w-auto md:mx-0"><AlertDescription>{error}</AlertDescription></Alert>}
    {canPost
      ? <ChatComposer draft={draft} onChange={setDraft} onSend={() => void send()} busy={busy} blocked={false} members={[]} mentionable={false} label={t("add")} maxLength={300} />
      : <p className="shrink-0 px-3 py-3 text-sm text-muted-foreground md:px-0">{t(eventState === "live" ? "off" : eventState === "scheduled" ? "notYet" : "closed")}</p>}
  </section>;
}
