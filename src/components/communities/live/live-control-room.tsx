/** Harvest-owned composition of the shared builder header, phone drawer, chips, avatar and installed shadcn parts (design approved 23 Dec 2026). No new kit code. */
"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, CircleAlert, Ellipsis, RadioTower, Trash2, X } from "lucide-react";
import { BuilderHeader, builderMainButton } from "@/components/builder/builder-phone";
import { CalmCover } from "@/components/cards/calm-cover";
import { LessonVideoPlayer } from "@/components/catalog/lesson-video";
import { LivePrayerQueue } from "@/components/communities/live/live-prayer-queue";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import UserAvatar from "@/components/user-avatar";
import { useCrmRequest } from "@/components/crm/request";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePolling } from "@/hooks/use-polling";
import { useLiveTime } from "@/components/livestream/live-time";
import { liveEmbedUrl, type LiveState } from "@/lib/community-live";
import { liveControlActions } from "@/lib/community-live-view";
import { cn } from "@/lib/utils";

export type ControlEvent = { id: string; title: string; state: LiveState; version: number; scheduledStart: string; scheduledEnd: string | null;
  startedAt: string | null; endedAt: string | null; commentsMode: "open" | "held" | "off"; autoCloseDue: boolean; viewerCount?: number };
type StaffComment = { id: string; seq: string; rev: string } & ({ state: "removed" } | { state: "visible" | "held" | "hidden"; body: string; authorName: string | null; mine: boolean; createdAt: string; pinnedAt: string | null });
type ReportSummary = { commentId: string; rev: string; state: "visible" | "held" | "hidden"; count: number; reasons: string[]; firstReportedAt: string };
export type ControlRoom = { communityId: string; canManage: boolean; activeEvent: ControlEvent | null; selectedEvent: ControlEvent | null; schedule: ControlEvent[];
  queues: { prayerCount: number; heldCount: number; reportedCommentCount: number; held: StaffComment[]; reports: ReportSummary[] } };
type Decision = "approve" | "hide" | "delete" | "dismiss";
type Video = { videoId: string; cover: string | null };

const card = "overflow-hidden rounded-2xl border bg-card shadow-soft";
const round = "size-11 shrink-0 rounded-full";

/**
 * The host control room (L5): the figures (watching, to approve, prayers), the held comments, the prayer requests and the reports, with Go live or End
 * livestream under them (owners and admins; an ended stream is never started again). On a desktop the video preview is on the left and the queue on the
 * right. Polls the room every few seconds while visible.
 */
export function LiveControlRoom({ slug, initial, prayer, video, backHref, watchHref }: { slug: string; initial: ControlRoom; prayer: boolean; video: Video | null; backHref: string; watchHref: string }) {
  const t = useTranslations("CommunityLive.control"), states = useTranslations("CommunityLive.states"), common = useTranslations("ComponentsAppShell"), time = useLiveTime(), request = useCrmRequest(), router = useRouter();
  const [room, setRoom] = useState(initial), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const [bodies, setBodies] = useState<Map<string, StaffComment>>(() => new Map());
  const [tab, setTab] = useState("comments"), [menu, setMenu] = useState(false), [now, setNow] = useState<number | null>(null);
  const wide = useMediaQuery("(min-width: 1024px)");
  const cursor = useRef("0");
  const event = room.selectedEvent ?? room.activeEvent;
  const endpoint = event ? `/api/communities/${slug}/live/control-room/${event.id}` : null;

  // The running time starts counting after the first paint, so the server's and the browser's clocks never disagree in the markup.
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0), timer = setInterval(tick, 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);

  const merge = useCallback((items: StaffComment[]) => setBodies((current) => {
    const next = new Map(current);
    for (const item of items) next.set(item.id, item);
    return next;
  }), []);
  usePolling({
    resource: endpoint,
    mode: "active",
    poll: async (signal) => {
      const response = await fetch(endpoint!, { signal, cache: "no-store" });
      if (response.ok) { const data = (await response.json()) as ControlRoom; if (!signal.aborted) setRoom(data); }
      // The host comment feed carries the text of reported comments (the report summary has ids only).
      const comments = await fetch(`/api/communities/${slug}/live/${event!.id}/comments/moderation?since=${cursor.current}`, { signal, cache: "no-store" });
      let more = false;
      if (comments.ok) {
        const page = (await comments.json()) as { cursor: string; comments: StaffComment[]; hasMore: boolean };
        if (!signal.aborted) { merge(page.comments); cursor.current = page.cursor; more = page.hasMore; }
      }
      return { status: response.status, headers: response.headers, activity: true, more };
    },
    onStop: () => router.refresh(),
  });
  const onPrayerCount = useCallback((count: number) => setRoom((current) => current.queues.prayerCount === count ? current : { ...current, queues: { ...current.queues, prayerCount: count } }), []);

  if (!event) return <div className="mx-auto flex w-full max-w-xl flex-col gap-4 p-4 lg:p-6" data-phone-fullscreen="">
    <BuilderHeader title={t("title")} backHref={backHref} />
    <EmptyState illustration="emptyLive" icon={RadioTower} title={t("noEvents")} />
  </div>;

  async function lifecycle(action: "start" | "end" | "replay") {
    setBusy(action); setError("");
    const result = await request<{ event: ControlEvent }>(endpoint!, { method: "POST", body: { kind: "event", action, version: event!.version } });
    setBusy("");
    if (!result.ok) return result.error;
    setRoom((current) => ({ ...current, selectedEvent: { ...result.data.event, viewerCount: current.selectedEvent?.viewerCount } }));
  }
  async function decide(commentId: string, rev: string, action: Decision) {
    setBusy(commentId); setError("");
    const result = await request<{ comment: StaffComment }>(endpoint!, { method: "POST", body: { kind: "comment", commentId, decision: { action, rev } } });
    setBusy("");
    if (!result.ok) { setError(result.error); return; }
    merge([result.data.comment]);
    setRoom((current) => ({ ...current, queues: { ...current.queues,
      held: current.queues.held.filter((item) => item.id !== commentId || action === "dismiss"),
      reports: current.queues.reports.filter((item) => item.commentId !== commentId),
      heldCount: Math.max(0, current.queues.heldCount - (current.queues.held.some((item) => item.id === commentId) && action !== "dismiss" ? 1 : 0)),
      reportedCommentCount: Math.max(0, current.queues.reportedCommentCount - (current.queues.reports.some((item) => item.commentId === commentId) ? 1 : 0)) } }));
  }

  const actions = room.canManage ? liveControlActions(event.state) : [];
  const minutes = event.state === "live" && event.startedAt && now !== null ? Math.max(0, Math.floor((now - Date.parse(event.startedAt)) / 60_000)) : null;
  const subtitle = minutes !== null ? minutes < 1 ? t("liveNow") : t("liveFor", { count: minutes }) : event.state === "scheduled" ? time.when(event.scheduledStart) : states(event.state);
  const text = (id: string) => { const item = bodies.get(id) ?? room.queues.held.find((entry) => entry.id === id); return item && item.state !== "removed" ? item : null; };
  const figure = (id: string, value: number, label: string) => <div className={cn(card, "p-3.5")} data-live-figure={id}><p className="text-2xl font-bold tabular-nums">{value}</p><p className="truncate text-xs text-muted-foreground">{label}</p></div>;
  const decisionButton = (id: string, rev: string, action: Decision, label: string, icon: React.ReactNode, tone: string) =>
    <button type="button" className={cn(round, "grid place-items-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 [&_svg]:size-5", tone)} aria-label={label} data-live-decide={action} disabled={busy === id} onClick={() => void decide(id, rev, action)}>{icon}</button>;
  const commentCard = (id: string, name: string, when: string | null, body: string, note: string | null, buttons: React.ReactNode) =>
    <li key={id} className={cn(card, "flex items-center gap-3 p-3.5")} data-live-queue-item="">
      <UserAvatar colored name={name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-muted-foreground">{[name, when, note].filter(Boolean).join(" · ")}</p>
        <p className="text-[15px] break-words whitespace-pre-wrap">{body}</p>
      </div>
      {buttons}
    </li>;
  const no = "bg-[var(--hv-field)] text-foreground", yes = "bg-[var(--hv-tile-green)] text-[var(--hv-tile-fg)]";
  const held = room.queues.held.filter((item): item is Extract<StaffComment, { body: string }> => item.state !== "removed");
  const toApprove = room.queues.heldCount, reported = room.queues.reportedCommentCount;

  const lifecycleButtons = (className: string) => actions.map((action) => <ConfirmDialog key={action} tone={action === "end" ? "destructive" : "neutral"}
    trigger={<Button type="button" data-round="" className={cn(className, action === "end" && "bg-[var(--live-red)] text-[var(--live-red-fg)] hover:bg-[var(--live-red)] hover:opacity-90")} disabled={busy !== ""} data-live-action={action}>{t(`lifecycle.${action}`)}</Button>}
    title={t(`confirm.${action}.title`)} description={t(`confirm.${action}.body`)} confirmLabel={t(`lifecycle.${action}`)} cancelLabel={t("cancel")} onConfirm={() => lifecycle(action)} />);
  const more = <PhoneRoundButton label={t("more")} onClick={() => setMenu(true)} data-live-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton>;
  return <div className={cn("mx-auto flex w-full max-w-xl min-w-0 flex-col gap-4 p-4 lg:max-w-none lg:p-6", actions.length > 0 && "pb-28")} data-phone-fullscreen="" data-live-control={event.state}>
    <div className="contents lg:hidden"><BuilderHeader title={event.title} savedNote={subtitle} backHref={backHref} menu={more} /></div>
    <div className="hidden items-center justify-between gap-3 lg:flex">
      <div className="min-w-0"><h1 className="truncate text-2xl font-bold tracking-tight">{event.title}</h1><p className="text-sm text-muted-foreground">{subtitle}</p></div>
      <div className="flex items-center gap-2">{wide && lifecycleButtons("h-11 rounded-full px-6 text-[15px] font-semibold")}{more}</div>
    </div>
    {event.autoCloseDue && <Alert data-live-autoclose=""><CircleAlert aria-hidden="true" /><AlertTitle>{t("autoCloseTitle")}</AlertTitle><AlertDescription>{t("autoCloseBody")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}

    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:items-start lg:gap-6">
      {video && <div className="max-lg:hidden" data-live-preview=""><LessonVideoPlayer key={event.id} video={{ provider: "youtube", id: video.videoId }} embedSrc={liveEmbedUrl(video.videoId)} title={event.title} poster={video.cover ?? undefined} art={<CalmCover seed={event.id} />} /></div>}
      {/* On a computer the queue runs the full height beside the video. */}
      <div className="flex min-w-0 flex-col gap-4 lg:h-[calc(100dvh-13rem)] lg:overflow-y-auto lg:pe-1">
        <div className="grid grid-cols-3 gap-2.5">
          {figure("viewers", event.viewerCount ?? 0, t("figures.watching"))}
          {figure("held", toApprove, t("figures.toApprove"))}
          {prayer ? figure("prayer", room.queues.prayerCount, t("figures.prayers", { count: room.queues.prayerCount })) : figure("reports", reported, t("figures.reported"))}
        </div>
        <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-3">
          <TabsList aria-label={t("sections")} className="h-auto! w-full [&_[role=tab]]:min-h-11 [&_[role=tab]]:flex-1">
            <TabsTrigger value="comments">{t("tabs.comments", { count: toApprove })}</TabsTrigger>
            {prayer && <TabsTrigger value="prayer">{t("tabs.prayer", { count: room.queues.prayerCount })}</TabsTrigger>}
            <TabsTrigger value="reported">{t("tabs.reported", { count: reported })}</TabsTrigger>
          </TabsList>
          <TabsContent value="comments">
            {held.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{t("heldEmpty")}</p> : <ul className="flex flex-col gap-2.5" aria-label={t("heldTitle")}>
              {held.map((item) => { const name = item.authorName || t("member"); return commentCard(item.id, name, time.clock(item.createdAt), item.body, null, <>
                {decisionButton(item.id, item.rev, "hide", t("hideNamed", { name }), <X aria-hidden="true" />, no)}
                {decisionButton(item.id, item.rev, "approve", t("approveNamed", { name }), <Check aria-hidden="true" />, yes)}
              </>); })}
            </ul>}
          </TabsContent>
          {prayer && <TabsContent value="prayer">{tab === "prayer" && <LivePrayerQueue slug={slug} eventId={event.id} onCount={onPrayerCount} />}</TabsContent>}
          <TabsContent value="reported">
            {room.queues.reports.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">{t("reportsEmpty")}</p> : <ul className="flex flex-col gap-2.5" aria-label={t("reportsTitle")}>
              {room.queues.reports.map((item) => {
                const comment = text(item.commentId), name = comment?.authorName || t("member");
                return commentCard(item.commentId, name, null, comment?.body ?? t("loadingComment"), t("reportCount", { count: item.count }), <>
                  {item.state === "visible" ? decisionButton(item.commentId, item.rev, "hide", t("hideNamed", { name }), <X aria-hidden="true" />, no)
                    : decisionButton(item.commentId, item.rev, "delete", t("deleteNamed", { name }), <Trash2 aria-hidden="true" />, no)}
                  {decisionButton(item.commentId, item.rev, "dismiss", t("keepNamed", { name }), <Check aria-hidden="true" />, yes)}
                </>);
              })}
            </ul>}
          </TabsContent>
        </Tabs>
      </div>
    </div>

    {actions.length > 0 && !wide && <div className="fixed inset-x-0 bottom-0 z-20 flex flex-col gap-2 border-t border-[var(--hv-row-line)] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">
      {lifecycleButtons(builderMainButton)}
    </div>}

    <PhoneSheet open={menu} onOpenChange={setMenu}>
      <PhoneSheetContent fit title={t("title")} closeLabel={common("phoneBack")} className="overflow-y-auto">
        <Link href={watchHref} prefetch={false} className={phoneSheetOption}>{t("watch")}</Link>
        {room.schedule.filter((item) => item.id !== event.id).map((item) => <Link key={item.id} href={`?event=${item.id}`} prefetch={false} onClick={() => setMenu(false)} className={phoneSheetOption}><span className="min-w-0 truncate">{item.title}</span></Link>)}
      </PhoneSheetContent>
    </PhoneSheet>
  </div>;
}
