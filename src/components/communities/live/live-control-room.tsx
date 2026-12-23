"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { useMoment, useReaderWhen } from "@/components/reader-zone";
import { ArrowLeft, CircleAlert, MessageSquareWarning, RadioTower } from "lucide-react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { LivePrayerQueue } from "@/components/communities/live/live-prayer-queue";
import { LiveStatCard } from "@/components/communities/live/live-stat-card";
import { liveTone } from "@/components/communities/live/live-stream";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCrmRequest } from "@/components/crm/request";
import { usePolling } from "@/hooks/use-polling";
import type { LiveState } from "@/lib/community-live";
import { liveControlActions } from "@/lib/community-live-view";

export type ControlEvent = { id: string; title: string; state: LiveState; version: number; scheduledStart: string; scheduledEnd: string | null;
  startedAt: string | null; endedAt: string | null; commentsMode: "open" | "held" | "off"; autoCloseDue: boolean; viewerCount?: number };
type StaffComment = { id: string; seq: string; rev: string } & ({ state: "removed" } | { state: "visible" | "held" | "hidden"; body: string; authorName: string | null; mine: boolean; createdAt: string; pinnedAt: string | null });
type ReportSummary = { commentId: string; rev: string; state: "visible" | "held" | "hidden"; count: number; reasons: string[]; firstReportedAt: string };
export type ControlRoom = { communityId: string; canManage: boolean; activeEvent: ControlEvent | null; selectedEvent: ControlEvent | null; schedule: ControlEvent[];
  queues: { heldCount: number; reportedCommentCount: number; held: StaffComment[]; reports: ReportSummary[] } };
type Decision = "approve" | "hide" | "delete" | "dismiss";

/**
 * The host control room (L5): pick a stream, start or end it (owners and admins; an ended stream is never started again), the viewer count (owners and
 * admins only, from the members' heartbeats), the auto-close flag, and the held comments and reports queues on the shared DataTable, with the prayer
 * request queue where prayer collection is on. Stat figures reuse the stat-card17 card. Polls the room every few seconds while visible.
 */
export function LiveControlRoom({ slug, initial, prayer, memberHref }: { slug: string; initial: ControlRoom; prayer: boolean; memberHref: string }) {
  const t = useTranslations("CommunityLive.control"), states = useTranslations("CommunityLive.states"), format = useFormatter(), moment = useMoment(), readerWhen = useReaderWhen(), request = useCrmRequest(), router = useRouter();
  const [room, setRoom] = useState(initial), [error, setError] = useState(""), [busy, setBusy] = useState("");
  const [bodies, setBodies] = useState<Map<string, StaffComment>>(() => new Map());
  const [tab, setTab] = useState("stream"), [prayerCount, setPrayerCount] = useState<number | null>(null);
  const cursor = useRef("0");
  const event = room.selectedEvent ?? room.activeEvent;
  const endpoint = event ? `/api/communities/${slug}/live/control-room/${event.id}` : null;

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

  if (!event) return <div className="space-y-4">
    <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
    <EmptyState icon={RadioTower} title={t("noEvents")} />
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
  const select = (id: string) => router.push(`?event=${id}`);
  const decisionButtons = (id: string, rev: string, options: Decision[]) => <div className="flex flex-wrap justify-end gap-2">
    {options.map((action) => <Button key={action} variant={action === "delete" ? "ghost" : "outline"} className="min-h-11 lg:min-h-8" disabled={busy === id}
      onClick={() => void decide(id, rev, action)}>{t(`decisions.${action}`)}</Button>)}
  </div>;
  const text = (id: string) => { const item = bodies.get(id) ?? room.queues.held.find((entry) => entry.id === id); return item && item.state !== "removed" ? item : null; };

  const heldColumns: DataTableColumn[] = [
    { id: "comment", header: t("columns.comment"), card: "title" },
    { id: "author", header: t("columns.author") },
    { id: "time", header: t("columns.time"), showFrom: "@lg" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, card: "actions", align: "end" },
  ];
  const heldRows: DataTableRow[] = room.queues.held.filter((item): item is Extract<StaffComment, { body: string }> => item.state !== "removed").map((item) => ({ id: item.id, label: t("heldRow"), cells: {
    comment: <p className="max-w-prose whitespace-pre-wrap break-words">{item.body}</p>,
    author: item.authorName || t("member"),
    time: <time dateTime={item.createdAt}>{moment(new Date(item.createdAt), { timeStyle: "short" })}</time>,
    actions: decisionButtons(item.id, item.rev, ["approve", "hide", "delete"]),
  } }));
  const reportColumns: DataTableColumn[] = [
    { id: "comment", header: t("columns.comment"), card: "title" },
    { id: "reports", header: t("columns.reports") },
    { id: "state", header: t("columns.state"), showFrom: "@lg" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, card: "actions", align: "end" },
  ];
  const reportRows: DataTableRow[] = room.queues.reports.map((item) => {
    const comment = text(item.commentId);
    return { id: item.commentId, label: t("reportRow"), cells: {
      comment: <p className="max-w-prose whitespace-pre-wrap break-words">{comment ? <><span className="font-medium">{t("by", { name: comment.authorName || t("member") })} </span>{comment.body}</> : t("loadingComment")}</p>,
      reports: t("reportCount", { count: item.count }),
      state: <StatusBadge tone={item.state === "visible" ? "neutral" : "warning"} label={t(`commentStates.${item.state}`)} />,
      actions: decisionButtons(item.commentId, item.rev, item.state === "visible" ? ["hide", "delete", "dismiss"] : ["delete", "dismiss"]),
    } };
  });

  return <div className="min-w-0 space-y-4 lg:space-y-6" data-phone-fullscreen="" data-live-control={event.state}>
    <div className="phone-header-curve phone-header-pin lg:hidden"><PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={() => router.push(memberHref)} /></div>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium break-words">{event.title}</span><StatusBadge tone={liveTone[event.state]} label={states(event.state)} dot /></p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {room.schedule.length > 1 && <Select value={event.id} onValueChange={select}>
          <SelectTrigger className="min-h-11 w-full sm:w-64" aria-label={t("pickStream")}><SelectValue /></SelectTrigger>
          <SelectContent>{room.schedule.map((item) => <SelectItem key={item.id} value={item.id} className="min-h-11">{item.title}</SelectItem>)}</SelectContent>
        </Select>}
        <Button asChild variant="outline" className="min-h-11 max-lg:hidden"><Link href={memberHref} prefetch={false}><ArrowLeft aria-hidden="true" />{t("back")}</Link></Button>
      </div>
    </div>
    {event.autoCloseDue && <Alert data-live-autoclose=""><CircleAlert aria-hidden="true" /><AlertTitle>{t("autoCloseTitle")}</AlertTitle><AlertDescription>{t("autoCloseBody")}</AlertDescription></Alert>}
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}

    <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-4">
      <TabsList aria-label={t("sections")} className="max-w-full overflow-x-auto">
        <TabsTrigger value="stream" className="min-h-11 lg:min-h-0">{t("tabs.stream")}</TabsTrigger>
        <TabsTrigger value="comments" className="min-h-11 lg:min-h-0">{t("tabs.comments", { count: room.queues.heldCount + room.queues.reportedCommentCount })}</TabsTrigger>
        {prayer && <TabsTrigger value="prayer" className="min-h-11 lg:min-h-0">{t("tabs.prayer")}</TabsTrigger>}
      </TabsList>
      <TabsContent value="stream" className="min-w-0 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {room.canManage && event.viewerCount !== undefined && <LiveStatCard id="viewers" title={t("stats.viewers")} value={format.number(event.viewerCount)} unit={t("stats.viewersUnit", { count: event.viewerCount })} />}
          <LiveStatCard id="held" title={t("stats.held")} value={format.number(room.queues.heldCount)} unit={t("stats.commentsUnit", { count: room.queues.heldCount })} />
          <LiveStatCard id="reports" title={t("stats.reports")} value={format.number(room.queues.reportedCommentCount)} unit={t("stats.commentsUnit", { count: room.queues.reportedCommentCount })} />
          {prayer && prayerCount !== null && <LiveStatCard id="prayer" title={t("stats.prayer")} value={format.number(prayerCount)} unit={t("stats.prayerUnit", { count: prayerCount })} />}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div><dt className="text-muted-foreground">{t("scheduled")}</dt><dd className="font-medium"><time dateTime={event.scheduledStart}>{readerWhen(event.scheduledStart)}</time></dd></div>
          {event.startedAt && <div><dt className="text-muted-foreground">{t("started")}</dt><dd className="font-medium"><time dateTime={event.startedAt}>{moment(new Date(event.startedAt), { dateStyle: "medium", timeStyle: "short" })}</time></dd></div>}
          <div><dt className="text-muted-foreground">{t("commentsMode")}</dt><dd className="font-medium">{t(`modes.${event.commentsMode}`)}</dd></div>
        </dl>
        {actions.length > 0 && <div className="flex flex-wrap gap-2">
          {actions.map((action) => <ConfirmDialog key={action} tone={action === "end" ? "destructive" : "neutral"}
            trigger={<Button variant={action === "end" ? "destructive" : "default"} className="min-h-11" disabled={busy !== ""}>{t(`lifecycle.${action}`)}</Button>}
            title={t(`confirm.${action}.title`)} description={t(`confirm.${action}.body`)} confirmLabel={t(`lifecycle.${action}`)} cancelLabel={t("cancel")} onConfirm={() => lifecycle(action)} />)}
        </div>}
      </TabsContent>
      <TabsContent value="comments" className="min-w-0 space-y-6">
        <section className="space-y-3" aria-labelledby="live-held-title">
          <h2 id="live-held-title" className="text-base font-semibold">{t("heldTitle")}</h2>
          <DataTable label={t("heldTitle")} columns={heldColumns} rows={heldRows} empty={<EmptyState icon={MessageSquareWarning} title={t("heldEmpty")} />} />
        </section>
        <section className="space-y-3" aria-labelledby="live-reports-title">
          <h2 id="live-reports-title" className="text-base font-semibold">{t("reportsTitle")}</h2>
          <DataTable label={t("reportsTitle")} columns={reportColumns} rows={reportRows} empty={<EmptyState icon={MessageSquareWarning} title={t("reportsEmpty")} />} />
        </section>
      </TabsContent>
      {prayer && <TabsContent value="prayer" className="min-w-0">
        {tab === "prayer" && <LivePrayerQueue slug={slug} eventId={event.id} onCount={setPrayerCount} />}
      </TabsContent>}
    </Tabs>
  </div>;
}
