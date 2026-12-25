"use client";
import { ButtonGroup } from "@/components/ui/button-group";
import { ChipRow } from "@/components/discover/discover-chips";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { addDays, addMonths, endOfMonth, endOfWeek, format, isSameDay, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { CalendarClock, ChevronLeft, ChevronRight, Clock3, Copy, Ellipsis, FileText, ListFilter, Newspaper, Settings2, UserCog, Pencil, Plus, RotateCw, ShieldAlert, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { MonthCalendar } from "@/components/events/month-calendar";
import { StatusBadge } from "@/components/status-badge";
import { DeliveryResults, deliveryTone } from "@/components/social/delivery-results";
import { DraftsPanel } from "@/components/social/drafts-panel";
import { PlatformLogo } from "@/components/social/platform-logo";
import { ScheduleDialog } from "@/components/social/schedule-dialog";
import { ScheduleManager } from "@/components/social/schedule-manager";
import { PlannerCard, EntryMarks, EntryPicture, EntryStatus } from "@/components/social/planner/planner-card";
import { DeclineDialog } from "@/components/social/planner/decline-dialog";
import { PlannerPhone } from "@/components/social/planner/planner-phone";
import { useApprovals } from "@/components/social/planner/use-approvals";
import { plannerEntries, type PlannerEntry } from "@/lib/social/planner-entries";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SettingsLink } from "@/components/settings/settings-link";
import { useReason } from "@/components/social/use-reason";
import { useSocialData } from "@/components/social/use-social-data";
import { WeekView } from "@/components/calendar/week-view";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { PhoneDraftList } from "@/components/social/phone/phone-draft-list";
import { cardWhen, PhonePostCard } from "@/components/social/phone/phone-post-card";
import { PhonePublish } from "@/components/social/phone/phone-publish";
import { PhoneQueue } from "@/components/social/phone/phone-queue";
import { PhoneQueueUnified } from "@/components/social/phone/phone-queue-unified";
import { socialApi, SocialApiError, type DraftSummary, type DraftView, type PlannerItem, type Target } from "@/lib/social/api";
import { parseMonth, type CalendarEvent } from "@/lib/event-view";
import { openingHour } from "@/lib/calendar-days";
import { joinParts } from "@/lib/social/join";
import { platformLabels } from "@/lib/social/labels";
import { socialPlatforms } from "@/lib/social/platforms";
import { browserTimeZone, formatClock, formatWhen } from "@/lib/social/time";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { PlannerArticle } from "@/server/blog";
import type { ExternalPlannerDelivery } from "@/server/external-blog";
import { defineStatusTones, type StatusTone } from "@/lib/status-tone";

const statuses = ["queued", "scheduled", "publishing", "published", "failed", "cancelled", "unknown"] as const;
type Action = { kind: "reschedule"; items: PlannerItem[]; whole: boolean } | { kind: "cancel"; item: PlannerItem } | { kind: "move"; item: PlannerItem; iso: string } | { kind: "place"; draft: { id: string; version: number }; iso: string } | { kind: "scheduleDraft"; draft: DraftSummary };
const dayMs = 86_400_000;
const weekChipTitle = (isOverlapLead: boolean) => isOverlapLead ? "order-first w-full truncate" : "line-clamp-2 break-words max-sm:sr-only @max-[3.5rem]:sr-only";

/** Queue (Drafts, Scheduled by day, Sent) and Calendar (week or month, with the drafts aside) over one set of actions: move, cancel, duplicate and per-destination retry. */
export function Planner({ tenantId, view: requested }: { tenantId: string; view: "queue" | "calendar" | "publish" }) {
  const t = useTranslations("SocialPublish.planner"), status = useTranslations("SocialPublish.status"), reason = useReason(), locale = useLocale(), phoneText = useTranslations("SocialPhone.queue");
  const router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const data = useSocialData(tenantId), api = useMemo(() => socialApi(tenantId), [tenantId]);
  const zone = useMemo(() => browserTimeZone(), []), wide = useMediaQuery("(min-width: 1280px)"), phone = useMediaQuery("(max-width: 767px)"), mobile = useIsMobile(), unified = useUnifiedPhone();
  // Publish is a phone page (start a post, pick up a draft); a wider screen shows the Queue there.
  const view = requested === "publish" && !mobile ? "queue" : requested;
  const mode = params.get("mode") === "month" ? "month" : "week", schedule = params.get("schedule") ?? "";
  const account = params.get("account") ?? "", platform = params.get("platform") ?? "", statusFilter = params.get("status") ?? "";
  const [now] = useState(() => new Date());
  const month = parseMonth(params.get("month") ?? undefined, now);
  const weekStart = startOfWeek(params.get("week") ? parseISO(params.get("week")!) : now, { weekStartsOn: 1 });
  const [items, setItems] = useState<PlannerItem[] | null>(null), [failed, setFailed] = useState(false), [reloadKey, setReloadKey] = useState(0);
  const [selectedDay, setSelectedDay] = useState<Date | null>(null), [agendaPick, setAgendaPick] = useState<Date | null>(null), [detail, setDetail] = useState<PlannerItem | null>(null), [action, setAction] = useState<Action | null>(null);
  const [manageOpen, setManageOpen] = useState(false), [manageNew, setManageNew] = useState(false), [draftsOpen, setDraftsOpen] = useState(false), [busyDraft, setBusyDraft] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<string | null>(null);
  const setParam = useCallback((patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString()); next.set("view", view);
    for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); }
    router.replace(`${pathname}?${next}`);
  }, [params, pathname, router, view]);
  const refresh = useCallback(() => { setReloadKey((value) => value + 1); data.reload(); }, [data]);
  // Settings' "Posting days" and "Posting time" rows come here (`?schedules=1`) with the schedules open.
  const askedSchedules = params.get("schedules") === "1", [schedulesShown, setSchedulesShown] = useState(false);
  if (askedSchedules !== schedulesShown) { setSchedulesShown(askedSchedules); if (askedSchedules) setManageOpen(true); }
  // A row of the Content list opens its post here (`?post=`), once it is among the loaded ones.
  const asked = params.get("post"), answered = useRef<string | null>(null);
  useEffect(() => {
    const found = asked && answered.current !== asked ? items?.find((item) => item.id === asked) : undefined;
    if (found) { answered.current = asked; setDetail(found); }
  }, [asked, items]);
  const describe = useCallback((cause: unknown) => {
    if (cause instanceof SocialApiError) {
      if (cause.unavailable) return t("unavailable");
      if (cause.conflict) return t("changed");
      const destinations = cause.details.destinations as { errors: string[] }[] | undefined;
      return reason(destinations?.[0]?.errors[0] ?? cause.code ?? "UNKNOWN");
    }
    return t("failed");
  }, [reason, t]);

  // Range: the visible grid for Calendar; two months back and ten ahead for Queue (the server allows a year).
  const range = useMemo(() => {
    // `now` is fixed when the screen opens: a clock read here changed the range on every render and restarted the fetch without end.
    if (view === "queue") return { from: addDays(now, -60), to: addDays(now, 300) };
    if (mode === "week") return { from: weekStart, to: addDays(weekStart, 7) };
    return { from: startOfWeek(startOfMonth(month), { weekStartsOn: 0 }), to: addDays(endOfWeek(endOfMonth(month), { weekStartsOn: 0 }), 1) };
  }, [view, mode, weekStart, month, now]);
  const rangeKey = `${range.from.toISOString()}|${range.to.toISOString()}`;
  useEffect(() => {
    if (data.state !== "ready" || view === "publish") return;
    const controller = new AbortController();
    void (async () => {
      try {
        const collected: PlannerItem[] = [];
        const kinds = view === "queue" ? ["queued", "scheduled", "published", "failed", "unknown"] : [statusFilter];
        for (const kind of kinds) {
          let cursor = ""; let pages = 0;
          do {
            const query: Record<string, string> = { from: range.from.toISOString(), to: range.to.toISOString(), timezone: zone, limit: "100", ...(kind ? { status: kind } : {}), ...(account ? { connectionId: account } : {}), ...(platform ? { platform } : {}), ...(cursor ? { cursor } : {}) };
            const page = await api.planner(query, controller.signal); collected.push(...Object.values(page.days).flat()); cursor = page.nextCursor ?? ""; pages++;
          } while (cursor && pages < 5);
        }
        if (controller.signal.aborted) return;
        setItems(collected.filter((item) => item.status !== "draft").sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))); setFailed(false);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    })();
    return () => controller.abort();
  // The range is compared by value (rangeKey).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, data.state, view, rangeKey, zone, account, platform, statusFilter, reloadKey]);

  // Blog articles (scheduled and published) sit in the same calendar. Only people who manage the blog get any; a refusal or an error leaves the grid as it was.
  const [articles, setArticles] = useState<PlannerArticle[]>([]);
  // Copies on connected blogs (not drafts) sit beside them, each at its own blog time.
  const [copies, setCopies] = useState<ExternalPlannerDelivery[]>([]);
  const t2 = useTranslations("Blog.planner"), blogStatus = useTranslations("Blog.status"), copyText = useTranslations("Blog.external");
  useEffect(() => {
    if (view !== "calendar") return;
    const controller = new AbortController();
    void fetch(`/api/workspaces/${tenantId}/blog/planner?from=${encodeURIComponent(range.from.toISOString())}&to=${encodeURIComponent(range.to.toISOString())}&includeDestinations=1`, { signal: controller.signal })
      .then(async (response) => {
        if (controller.signal.aborted) return;
        const body = response.ok ? await response.json() as { articles: PlannerArticle[]; destinations: ExternalPlannerDelivery[] } | PlannerArticle[] : [];
        setArticles(Array.isArray(body) ? body : body.articles);
        setCopies(Array.isArray(body) ? [] : body.destinations.filter((copy) => copy.mode !== "draft"));
      }).catch(() => {});
    return () => controller.abort();
  // The range is compared by value (rangeKey).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, view, rangeKey, reloadKey]);
  const shownArticles = useMemo(() => account || platform || schedule || (statusFilter && statusFilter !== "scheduled" && statusFilter !== "published") ? [] : articles.filter((a) => !statusFilter || a.status === statusFilter), [articles, account, platform, schedule, statusFilter]);
  const articleById = useMemo(() => new Map(shownArticles.map((a) => [`article:${a.id}`, a])), [shownArticles]);
  const shownCopies = useMemo(() => account || platform || schedule || statusFilter ? [] : copies, [copies, account, platform, schedule, statusFilter]);
  const copyById = useMemo(() => new Map(shownCopies.map((c) => [`blogcopy:${c.id}`, c])), [shownCopies]);
  const copyTone = defineStatusTones({ queued: "pending", scheduled_on_blog: "info", published: "success", draft_on_blog: "neutral", failed: "danger", changed_on_blog: "warning" });
  const copyLabel = (copy: ExternalPlannerDelivery) => joinParts([copyText("planner", { platform: platformLabels[copy.platform] }), copyText(`status.${copy.status}`), copy.title], ", ");
  // Open the week an hour before its first post (or at 7 AM), not at midnight; the shared grid scrolls once the posts are loaded.
  const openAt = items === null ? undefined
    : openingHour(items.filter((item) => item.status !== "draft").map((item) => ({ start: new Date(item.at), end: new Date(item.at) })), weekStart, addDays(weekStart, 7));
  const visible = useMemo(() => (items ?? []).filter((item) => !schedule || item.scheduleId === schedule), [items, schedule]);
  const connectionName = (item: PlannerItem) => { const connection = data.connections.find((entry) => entry.id === item.connectionId); return connection?.displayName ?? (item.platform ? platformLabels[item.platform] : ""); };
  const byId = useMemo(() => new Map(visible.map((item) => [item.id, item])), [visible]);
  const logo = (item: PlannerItem) => item.platform ? <PlatformLogo colored platform={item.platform} className={cn("size-3.5 shrink-0", item.status === "failed" && "text-destructive")} /> : null;
  const monthChip = (event: CalendarEvent) => { const copy = copyById.get(event.id); if (copy) return <><PlatformLogo colored platform={copy.platform} className="size-3.5 shrink-0" /><span className="truncate max-sm:sr-only"><span className="opacity-70">{formatClock(copy.at, zone, locale)} </span>{copy.title}</span><span className="sr-only">{copyLabel(copy)}</span></>;
    const article = articleById.get(event.id); if (article) return <><Newspaper className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate max-sm:sr-only"><span className="opacity-70">{formatClock(article.at, zone, locale)} </span>{article.title}</span><span className="sr-only">{joinParts([t2("article"), blogStatus(article.status)], ", ")}</span></>;
    const item = byId.get(event.id); if (!item) return null;
    return <>{logo(item)}<span className="truncate max-sm:sr-only"><span className="opacity-70">{formatClock(item.at, zone, locale)} </span>{event.title}</span>
      <span className="sr-only">{joinParts([item.platform ? platformLabels[item.platform] : "", status(item.status), formatClock(item.at, zone, locale)], ", ")}</span></>; };
  const weekChip = (event: CalendarEvent, isOverlapLead: boolean) => { const entry = entries.find((one) => one.id === event.id || (one.kind === "post" && one.items.some((item) => item.id === event.id)));
    if (!entry) return null;
    // A blog copy is named as a copy, so it is never read as a post on a network; an article names the copies that go with it.
    const names = entry.kind === "copy" ? copyLabel(entry.copy) : joinParts([entry.kind === "article" ? t2("article") : "",
      entry.kind === "article" ? entry.together.map((copy) => joinParts([copyText("planner", { platform: platformLabels[copy.platform] }), copyText(`status.${copy.status}`)], ", ")).join(", ") : entry.platforms.map((value) => platformLabels[value as keyof typeof platformLabels] ?? value).join(", "),
      entry.approval ? t("waiting") : status(entry.status), event.title], ", ");
    return <><span aria-hidden="true" className="flex items-center gap-1 text-xs text-muted-foreground"><EntryMarks entry={entry} /><span className="truncate @max-[5rem]:sr-only">{formatClock(entry.at, zone, locale)}</span>
        <EntryPicture tenantId={tenantId} fileId={entry.mediaFileId} className="ms-auto size-6 shrink-0 rounded-[6px] object-cover @max-[7rem]:hidden" /></span>
      <span aria-hidden="true" className={weekChipTitle(isOverlapLead)}>{event.title}</span>
      <span aria-hidden="true" className="@max-[5rem]:sr-only"><EntryStatus entry={entry} /></span>
      <span className="sr-only">{names}</span></>; };

  // Cards: one per draft and time, an article with its websites, what waits for a decision marked.
  const { approvals, approve, decline } = useApprovals(tenantId, reloadKey);
  const entries = plannerEntries(visible, shownArticles, shownCopies, approvals);
  const [declining, setDeclining] = useState<PlannerEntry | null>(null), [deciding, setDeciding] = useState(false), [waitingOpen, setWaitingOpen] = useState(() => params.get("waiting") === "1"), [pickedDay, setPickedDay] = useState<Date | null>(null);
  const openEntry = (entry: PlannerEntry) => {
    setWaitingOpen(false);
    if (entry.kind === "post") setDetail(entry.items[0]);
    else router.push(`/workspaces/${tenantId}/blog/${entry.kind === "article" ? entry.articleId : entry.postId}`);
  };
  async function approveEntry(entry: PlannerEntry) {
    if (!entry.approval) return; setDeciding(true);
    try { await approve(entry.approval); notify.success(t("approved")); }
    catch (cause) { notify.error(describe(cause)); }
    finally { setDeciding(false); refresh(); }
  }
  async function declineEntry(note: string) {
    if (!declining?.approval) return;
    try { await decline(declining.approval, note); notify.success(t("declined")); }
    catch (cause) { throw new Error(describe(cause)); }
    finally { refresh(); }
  }

  // One block per card on the calendar.
  const events: CalendarEvent[] = entries.map((entry) => ({ id: entry.kind === "post" ? entry.items[0].id : entry.id, title: entry.text || t("noText"), start: new Date(entry.at), end: new Date(new Date(entry.at).getTime() + 60 * 60_000),
    status: entry.status === "cancelled" || entry.status === "failed" && entry.kind === "copy" ? "cancelled" : "published", ended: entry.status === "published" }));

  // Actions ---------------------------------------------------------------------------------------------
  const zoneOf = (item: PlannerItem) => item.displayTimezone || zone;
  async function applyMove(item: PlannerItem, target: Target) {
    try { await api.change(item.draftId!, { action: "moveDelivery", version: item.version, deliveryId: item.id, deliveryVersion: item.deliveryVersion, target }); notify.success(t("moved")); refresh(); }
    catch (cause) { if (cause instanceof SocialApiError && cause.conflict) refresh(); throw new Error(describe(cause)); }
  }
  async function applyWhole(items: PlannerItem[], target: Target) {
    const first = items[0];
    try { await api.change(first.draftId!, { action: "move", version: first.version, target }); notify.success(t("moved")); refresh(); }
    catch (cause) { if (cause instanceof SocialApiError && cause.conflict) refresh(); throw new Error(describe(cause)); }
  }
  async function cancelPost(item: PlannerItem) {
    try {
      await api.change(item.draftId!, { action: "cancel", version: item.version });
      const fresh = (await api.draft(item.draftId!)).draft, cancelled = fresh.destinations.filter((delivery) => delivery.status === "cancelled").length, rest = fresh.destinations.length - cancelled;
      // The server cancels only deliveries that are scheduled or failed and have no provider record; others are left alone and shown with their own state.
      notify.info(rest === 0 ? t("cancelledAll") : t("cancelledSome", { cancelled, total: fresh.destinations.length, rest })); refresh();
    } catch (cause) { if (cause instanceof SocialApiError && cause.conflict) refresh(); throw new Error(describe(cause)); }
  }
  async function duplicate(draftId: string, version: number) {
    try { const copy = await api.change(draftId, { action: "duplicate", version }); router.push(`/workspaces/${tenantId}/social/compose?draft=${copy.draft.id}`); }
    catch (cause) { notify.error(describe(cause)); }
  }
  async function place(draft: { id: string; version: number }, target: Target) {
    try { await api.change(draft.id, { action: "schedule", version: draft.version, target }); notify.success(t("draftScheduled")); refresh(); }
    catch (cause) { throw new Error(describe(cause)); }
  }
  async function retry(draft: DraftView, deliveryId: string, version: number) {
    try { await api.change(draft.id, { action: "retry", version: draft.version, deliveries: [{ id: deliveryId, version }] }); notify.success(t("retried")); refresh(); }
    catch (cause) { notify.error(describe(cause)); }
  }
  async function duplicateDraftSummary(summary: DraftSummary) { setBusyDraft(summary.id); await duplicate(summary.id, summary.version); setBusyDraft(null); }

  async function retryItem(item: PlannerItem) {
    if (!item.draftId) return; setRetrying(item.id);
    try { const fresh = (await api.draft(item.draftId)).draft; const delivery = fresh.destinations.find((entry) => entry.id === item.id);
      if (delivery) await api.change(fresh.id, { action: "retry", version: fresh.version, deliveries: [{ id: delivery.id, version: delivery.version }] }); notify.success(t("retried")); refresh(); }
    catch (cause) { notify.error(describe(cause)); } finally { setRetrying(null); }
  }
  const dropAt = (day: Date, time: number, dt: DataTransfer) => { const target = new Date(day); target.setHours(Math.floor(time), Math.round((time % 1) * 60), 0, 0); handleDrop(target, dt); };
  const handleDrop = (target: Date, dt: DataTransfer) => {
    const raw = dt.getData("application/x-harvest-draft");
    if (raw) { try { setAction({ kind: "place", draft: JSON.parse(raw) as { id: string; version: number }, iso: target.toISOString() }); } catch { /* ignored: not our drag */ } return; }
    const item = byId.get(dt.getData("application/x-harvest-post"));
    if (item && (item.status === "queued" || item.status === "scheduled")) setAction({ kind: "move", item, iso: target.toISOString() });
    else if (item) notify.info(t("notMovable"));
  };
  const keepTime = (day: Date, from: PlannerItem | undefined, hour?: number) => { const base = from ? new Date(from.at) : new Date(); const next = new Date(day); next.setHours(hour ?? base.getHours(), from ? base.getMinutes() : 0, 0, 0); return next; };
  const dropOnDay = (day: Date, dt: DataTransfer) => handleDrop(dt.getData("application/x-harvest-draft") ? new Date(new Date(day).setHours(9, 0, 0, 0)) : keepTime(day, byId.get(dt.getData("application/x-harvest-post"))), dt);


  // Rendering --------------------------------------------------------------------------------------------
  const header = <h1 className="text-page-title font-semibold tracking-tight">{t("plannerTitle")}</h1>;
  if (data.state === "loading") return <div className="space-y-4" aria-busy="true"><Skeleton className="h-16 w-full" /><Skeleton className="h-64 w-full" /></div>;
  if (data.state === "unavailable") return <div className="space-y-4">{header}<EmptyState icon={ShieldAlert} title={t("unavailableTitle")} description={t("unavailable")} solid /></div>;
  if (data.state === "error") return <div className="space-y-4">{header}<Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={data.reload}>{t("retry")}</Button></AlertDescription></Alert></div>;

  const newPost = <Button asChild size="responsive"><Link href={`/workspaces/${tenantId}/social/compose`} prefetch={false}><Plus aria-hidden="true" />{t("newPost")}</Link></Button>;
  const href = (patch: Record<string, string>) => { const next = new URLSearchParams(params.toString()); next.set("view", "calendar"); for (const [key, value] of Object.entries(patch)) next.set(key, value); return `${pathname}?${next}`; };
  const drafts = <DraftsPanel tenantId={tenantId} drafts={data.drafts} connections={data.connections} draggable onSchedule={(draft) => setAction({ kind: "scheduleDraft", draft })} onDuplicate={(draft) => void duplicateDraftSummary(draft)} busyId={busyDraft} />;
  const draftsSheet = <Sheet open={draftsOpen && !(wide && view === "calendar")} onOpenChange={setDraftsOpen}><SheetContent className="w-full overflow-y-auto sm:max-w-md" aria-describedby={undefined}><SheetHeader><SheetTitle>{t("draftsTitle")}</SheetTitle></SheetHeader><div className="p-4 pt-0">{drafts}</div></SheetContent></Sheet>;

  const lineOf = (item: PlannerItem) => joinParts([item.platform ? platformLabels[item.platform] : "", connectionName(item)]);
  const logos = (group: PlannerItem[]) => <span className="inline-flex items-center gap-1.5">{group.map((item) => <span key={item.id} className="inline-flex" title={lineOf(item)}>{logo(item)}<span className="sr-only">{lineOf(item)}</span></span>)}</span>;
  const dayLabel = (iso: string) => { const date = new Date(iso); const diff = Math.round((new Date(format(date, "yyyy-MM-dd")).getTime() - new Date(format(now, "yyyy-MM-dd")).getTime()) / dayMs);
    return { key: format(date, "yyyy-MM-dd"), title: diff === 0 ? t("today") : diff === 1 ? t("tomorrow") : new Intl.DateTimeFormat(locale, { weekday: "long" }).format(date), date: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(date) }; };
  const group = (list: PlannerItem[]) => { const map = new Map<string, PlannerItem[]>(); for (const item of list) { const key = `${item.draftId ?? item.id}|${item.at}`; map.set(key, [...(map.get(key) ?? []), item]); } return [...map.values()]; };
  const upcoming = group(visible.filter((item) => item.status === "queued" || item.status === "scheduled" || item.status === "publishing")), attention = group(visible.filter((item) => item.status === "failed" || item.status === "unknown"));
  const sent = group(visible.filter((item) => item.status === "published")).reverse();
  const days = new Map<string, { title: string; date: string; groups: PlannerItem[][] }>();
  for (const entry of upcoming) { const label = dayLabel(entry[0].at); const day = days.get(label.key) ?? { title: label.title, date: label.date, groups: [] }; day.groups.push(entry); days.set(label.key, day); }
  const destinations = (entry: PlannerItem[]) => <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0" aria-label={t("destinations")}>{entry.map((item) => <li key={item.id} className="flex items-center gap-1.5 text-xs" data-delivery-status={item.status}>
        {logo(item)}<span className="sr-only">{lineOf(item)}</span><StatusBadge tone={deliveryTone(item.status)} label={status(item.status)} dot />
        {item.status === "failed" && item.lastErrorCode && <span className="text-destructive">{reason(item.lastErrorCode)}</span>}
        {item.retryable && item.draftId && <Button type="button" variant="ghost" size="xs" className="min-h-11 lg:min-h-6" disabled={retrying === item.id} onClick={() => void retryItem(item)}><RotateCw aria-hidden="true" />{t("retry")}</Button>}</li>)}</ul>;
  const card = (entry: PlannerItem[], kind: "scheduled" | "sent" | "attention") => { const first = entry[0], mixed = entry.some((item) => item.status !== entry[0].status) || kind === "attention" || entry.length > 1;
    return <article key={`${first.id}-${kind}`} className="space-y-2 rounded-lg border bg-card p-3" data-testid={kind === "sent" ? "sent-item" : "queue-item"} data-queue-kind={kind}>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{kind === "sent" && <StatusBadge tone="success" label={status("published")} />}<span className="font-semibold text-foreground">{kind === "sent" ? formatWhen(first.at, zoneOf(first), locale) : formatClock(first.at, zoneOf(first), locale)}</span>{logos(entry)}</p>
      <p className="line-clamp-3 break-words text-sm">{first.summary || t("noText")}</p>
      {mixed && destinations(entry)}
      {kind !== "sent" && <div className="mt-1 flex items-center gap-1 border-t pt-2" data-testid="queue-actions">
        <Button type="button" variant="outline" size="responsive" className="mr-auto" onClick={() => setDetail(first)}><Pencil aria-hidden="true" />{t("edit")}</Button>
        {entry.every((item) => item.status === "queued" || item.status === "scheduled") && <Button type="button" variant="ghost" size="icon-responsive" title={t("reschedule")} aria-label={t("reschedule")} onClick={() => setAction({ kind: "reschedule", items: entry, whole: true })}><CalendarClock aria-hidden="true" /></Button>}
        <Button type="button" variant="ghost" size="icon-responsive" title={t("duplicate")} aria-label={t("duplicate")} disabled={!first.draftId} onClick={() => void duplicate(first.draftId!, first.version)}><Copy aria-hidden="true" /></Button>
        <Button type="button" variant="ghost" size="icon-responsive" className="text-muted-foreground hover:text-destructive" title={t("cancel")} aria-label={t("cancel")} disabled={!first.draftId} onClick={() => setAction({ kind: "cancel", item: first })}><XCircle aria-hidden="true" /></Button>
      </div>}
    </article>; };
  const column = (id: string, title: string, count: number, body: React.ReactNode, aside?: string) => <section data-queue-column={id} aria-labelledby={`col-${id}`} className="flex min-w-0 flex-col rounded-xl border bg-muted/30">
    <header className="flex items-center gap-2 border-b px-4 py-3"><h2 id={`col-${id}`} className="text-sm font-semibold">{title}</h2><span className="text-xs text-muted-foreground">{count}</span>{aside && <span className="ml-auto text-xs text-muted-foreground">{aside}</span>}</header>
    <div className="flex max-h-[40rem] min-h-40 flex-col gap-2 overflow-y-auto p-3">{body}</div></section>;
  const none = (text: string) => <p className="px-1 py-6 text-center text-sm text-muted-foreground">{text}</p>;
  const zoneName = (zone.split("/").pop() ?? zone).replace(/_/g, " ");
  const queueBody = items === null && !failed ? <Skeleton className="h-64 w-full" /> : failed ? <Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")}</AlertDescription></Alert>
    : <div className="grid min-w-0 gap-3 lg:grid-cols-3" data-testid="queue-list">
      {column("drafts", t("draftsTitle"), data.drafts.length, data.drafts.length === 0 ? none(t("nothingDrafts")) : <DraftsPanel tenantId={tenantId} drafts={data.drafts} connections={data.connections} onSchedule={(draft) => setAction({ kind: "scheduleDraft", draft })} onDuplicate={(draft) => void duplicateDraftSummary(draft)} busyId={busyDraft} />)}
      {column("scheduled", t("scheduled"), upcoming.length, <>
        {attention.length > 0 && <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2" data-testid="attention"><h3 className="px-1 text-sm font-semibold text-destructive">{t("attention", { count: attention.length })}</h3>{attention.map((entry) => card(entry, "attention"))}</div>}
        {upcoming.length === 0 ? <div className="text-center">{none(t("nothingScheduled"))}<Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/social/compose`} prefetch={false}><Plus aria-hidden="true" />{t("writePost")}</Link></Button></div> : [...days.entries()].map(([key, day]) => <div key={key} data-queue-day={key} className="space-y-2"><h3 className="px-1 pt-1 text-sm font-semibold">{day.title} <span className="font-normal text-muted-foreground">{day.date}</span></h3>{day.groups.map((entry) => card(entry, "scheduled"))}</div>)}</>, zoneName)}
      {column("sent", t("sent"), sent.length, sent.length === 0 ? none(t("nothingSent")) : sent.map((entry) => card(entry, "sent")))}
    </div>;

  const dayItems = selectedDay ? visible.filter((item) => isSameDay(new Date(item.at), selectedDay)) : [];
  // Blog articles and their copies on connected blogs as day rows (phone agenda and the month's selected day); each opens the article.
  const blogRow = (key: string, icon: React.ReactNode, name: string, line: string, tone: StatusTone, label: string, postId: string) =>
    <li key={key} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3" data-testid="planner-blog-row">
      <div className="flex min-w-0 flex-1 items-center gap-2">{icon}<div className="min-w-0"><p className="truncate text-sm font-medium">{name}</p><p className="truncate text-xs text-muted-foreground">{line}</p></div></div>
      <StatusBadge tone={tone} label={label} dot /><Button asChild variant="outline" size="responsive"><Link href={`/workspaces/${tenantId}/blog/${postId}`}>{t("open")}<span className="sr-only"> {name}</span></Link></Button></li>;
  const blogDay = (day: Date) => [
    ...shownArticles.filter((a) => isSameDay(new Date(a.at), day)).map((a) => ({ at: a.at, node: blogRow(`article:${a.id}`, <Newspaper className="size-4 shrink-0" aria-hidden="true" />, a.title,
      joinParts([t2("article"), formatWhen(a.at, zone, locale)]), a.status === "published" ? "success" : "info", blogStatus(a.status), a.id) })),
    ...shownCopies.filter((c) => isSameDay(new Date(c.at), day)).map((c) => ({ at: c.at, node: blogRow(`blogcopy:${c.id}`, <PlatformLogo colored platform={c.platform} className="size-4 shrink-0" />, c.title,
      joinParts([copyText("planner", { platform: platformLabels[c.platform] }), formatWhen(c.at, zone, locale)]), copyTone(c.status), copyText(`status.${c.status}`), c.postId) })),
  ];
  const dayRows = (items: PlannerItem[], day: Date) => [...items.map((item) => ({ at: item.at, node: row(item) })), ...blogDay(day)].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((entry) => entry.node);
  const row = (item: PlannerItem) => <li key={item.id} className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-3" data-testid="planner-row" data-status={item.status}>
    <div className="flex min-w-0 flex-1 items-center gap-2">{logo(item)}<div className="min-w-0"><p className="truncate text-sm font-medium">{item.summary || t("noText")}</p><p className="truncate text-xs text-muted-foreground">{joinParts([lineOf(item), formatWhen(item.at, zoneOf(item), locale)])}</p></div></div>
    <StatusBadge tone={deliveryTone(item.status)} label={status(item.status)} dot /><Button type="button" variant="outline" size="responsive" onClick={() => setDetail(item)}>{t("open")}</Button></li>;
  // Phones: one day at a time (day strip + that day's posts as full-width rows) instead of seven cramped columns.
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const agendaDay = (agendaPick && weekDays.some((day) => isSameDay(day, agendaPick)) ? agendaPick : weekDays.find((day) => isSameDay(day, now))) ?? weekDays[0];
  const agendaItems = visible.filter((item) => isSameDay(new Date(item.at), agendaDay)).sort((a, b) => a.at.localeCompare(b.at));
  const agenda = <div className="space-y-3" data-testid="day-agenda">
    <div role="group" aria-label={t("agendaDays")} className="grid grid-cols-7 gap-1">
      {weekDays.map((day) => { const count = visible.filter((item) => isSameDay(new Date(item.at), day)).length + blogDay(day).length, picked = isSameDay(day, agendaDay);
        return <button key={day.toISOString()} type="button" data-testid="agenda-day" aria-pressed={picked} aria-label={t("agendaDay", { day: format(day, "EEEE, MMMM d"), count })} onClick={() => setAgendaPick(day)}
          className={cn("flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", picked ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground")}>
          <span aria-hidden="true">{format(day, "EEEEE")}</span><span aria-hidden="true" className="text-sm font-semibold">{format(day, "d")}</span>
          <span aria-hidden="true" className={cn("mt-0.5 size-1 rounded-full", count > 0 ? (picked ? "bg-primary-foreground" : "bg-primary") : "bg-transparent")} /></button>; })}
    </div>
    <section aria-live="polite" aria-labelledby="planner-agenda-day" className="space-y-2"><h2 id="planner-agenda-day" className="text-sm font-medium text-muted-foreground">{format(agendaDay, "EEEE, MMMM d")}</h2>
      {agendaItems.length + blogDay(agendaDay).length === 0 ? <p className="text-sm text-muted-foreground">{t("emptyDay")}</p> : <ul className="m-0 list-none space-y-2 p-0">{dayRows(agendaItems, agendaDay)}</ul>}</section>
  </div>;
  const overlapRow = (event: CalendarEvent) => { const copy = copyById.get(event.id); if (copy) return <><PlatformLogo colored platform={copy.platform} className="size-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate"><span className="text-muted-foreground">{formatClock(copy.at, zone, locale)} </span>{copy.title}</span><span className="sr-only">{copyLabel(copy)}</span></>;
    const article = articleById.get(event.id); if (article) return <><Newspaper className="size-3.5 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 truncate"><span className="text-muted-foreground">{formatClock(article.at, zone, locale)} </span>{article.title}</span><span className="sr-only">{joinParts([t2("article"), blogStatus(article.status)], ", ")}</span>{entries.flatMap((entry) => entry.id === event.id && entry.kind === "article" ? entry.together : []).map((copy) => <span key={copy.id} className="sr-only">{copyLabel(copy)}</span>)}</>;
    const item = byId.get(event.id); if (!item) return null;
    return <>{logo(item)}<span className="min-w-0 flex-1 truncate"><span className="text-muted-foreground">{formatClock(item.at, zone, locale)} </span>{event.title}</span><span className="sr-only">{joinParts([item.platform ? platformLabels[item.platform] : "", status(item.status)], ", ")}</span></>; };
  const title = mode === "week" ? new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(weekStart) : new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);
  const prev = mode === "week" ? href({ mode: "week", week: format(addDays(weekStart, -7), "yyyy-MM-dd") }) : href({ mode: "month", month: format(addMonths(month, -1), "yyyy-MM") });
  const next = mode === "week" ? href({ mode: "week", week: format(addDays(weekStart, 7), "yyyy-MM-dd") }) : href({ mode: "month", month: format(addMonths(month, 1), "yyyy-MM") });
  const todayHref = mode === "week" ? href({ mode: "week", week: format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd") }) : href({ mode: "month", month: format(new Date(), "yyyy-MM") });
  const filterFields = <div className="flex flex-col gap-2" role="group" aria-label={t("filters")}>
    <NativeSelect aria-label={t("account")} value={account} onChange={(event) => setParam({ account: event.target.value })} className="min-h-11 w-full">
      <NativeSelectOption value="">{t("allAccounts")}</NativeSelectOption>{data.connections.map((connection) => <NativeSelectOption key={connection.id} value={connection.id}>{connection.displayName ?? platformLabels[connection.platform]}</NativeSelectOption>)}</NativeSelect>
    <NativeSelect aria-label={t("platform")} value={platform} onChange={(event) => setParam({ platform: event.target.value })} className="min-h-11 w-full">
      <NativeSelectOption value="">{t("allPlatforms")}</NativeSelectOption>{socialPlatforms.filter((value) => data.connections.some((connection) => connection.platform === value)).map((value) => <NativeSelectOption key={value} value={value}>{platformLabels[value]}</NativeSelectOption>)}</NativeSelect>
    <NativeSelect aria-label={t("statusLabel")} value={statusFilter} onChange={(event) => setParam({ status: event.target.value })} className="min-h-11 w-full">
      <NativeSelectOption value="">{t("allStatuses")}</NativeSelectOption>{statuses.map((value) => <NativeSelectOption key={value} value={value}>{status(value)}</NativeSelectOption>)}</NativeSelect>
    <NativeSelect aria-label={t("scheduleFilter")} value={schedule} onChange={(event) => setParam({ schedule: event.target.value })} className="min-h-11 w-full">
      <NativeSelectOption value="">{t("allSchedules")}</NativeSelectOption>{data.schedules.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}</NativeSelect>
    <span className="text-xs text-muted-foreground" data-testid="calendar-zone">{zoneName}</span>
  </div>;
  const filtered = [account, platform, statusFilter, schedule].filter(Boolean).length;
  const viewModes = (["week", "month", "list"] as const).map((value) => ({ id: value, label: t(value), active: value === "list" ? view === "queue" : view === "calendar" && mode === value,
    onSelect: () => value === "list" ? setParam({ view: "queue" }) : setParam({ view: "calendar", mode: value }) }));
  const moreItems = <>
    <DropdownMenuItem className="min-h-11" onSelect={() => setManageOpen(true)}><Settings2 aria-hidden="true" />{t("manageSchedules")}</DropdownMenuItem>
    <DropdownMenuItem asChild className="min-h-11"><SettingsLink section="connections" href={`/workspaces/${tenantId}/social/accounts`}><UserCog aria-hidden="true" />{t("accounts")}</SettingsLink></DropdownMenuItem>
  </>;
  const desktopHeader = <header className="flex flex-wrap items-center justify-between gap-3" data-testid="planner-header">
    <div className="flex items-center gap-1">
      <h1 className="text-page-title font-semibold tracking-tight" aria-live="polite" data-testid="calendar-title">{view === "calendar" ? title : t("plannerTitle")}</h1>
      {view === "calendar" && <><Button asChild variant="ghost" size="icon-responsive"><Link href={prev} prefetch={false} aria-label={mode === "week" ? t("previousWeek") : t("previousMonth")}><ChevronLeft aria-hidden="true" /></Link></Button>
        <Button asChild variant="ghost" size="icon-responsive"><Link href={next} prefetch={false} aria-label={mode === "week" ? t("nextWeek") : t("nextMonth")}><ChevronRight aria-hidden="true" /></Link></Button>
        <Button asChild variant="ghost" size="responsive"><Link href={todayHref} prefetch={false}>{t("today")}</Link></Button></>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      {approvals.length > 0 && <Button type="button" variant="secondary" size="responsive" className="rounded-full" onClick={() => setWaitingOpen(true)}>{t("waitingCount", { count: approvals.length })}</Button>}
      <Button type="button" variant="secondary" size="responsive" className="rounded-full" aria-expanded={draftsOpen} onClick={() => setDraftsOpen((open) => !open)}>{t("draftsCount")}<span className="tabular-nums" data-testid="draft-count">{data.drafts.length}</span></Button>
      <ChipRow label={t("viewMode")} labelHidden className="mx-0 px-0" chips={viewModes} />
      <ButtonGroup>
      <Popover><PopoverTrigger asChild><Button type="button" variant={filtered ? "default" : "outline"} size="icon-responsive" aria-label={t("filter")}><ListFilter aria-hidden="true" /></Button></PopoverTrigger>
        <PopoverContent align="end" className="w-64">{filterFields}</PopoverContent></Popover>
      <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon-responsive" aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">{moreItems}</DropdownMenuContent></DropdownMenu>
      </ButtonGroup>
      {newPost}
    </div>
  </header>;
  const beside = wide && view === "calendar" && draftsOpen;
  const calendarBody = <div className={cn("grid min-w-0 items-start gap-4", beside && "grid-cols-[minmax(0,1fr)_18rem]")}><div className="min-w-0 space-y-4">
        {failed && <Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")}</AlertDescription></Alert>}
        {mode === "month" ? <><MonthCalendar currentDate={month} events={events} selectedDay={selectedDay} onDaySelect={setSelectedDay} monthHref={(value) => href({ mode: "month", month: value })} namespace="SocialPublish.planner" weekStartsOn={1} renderChip={monthChip} onDropOnDay={dropOnDay} />
          <section aria-live="polite" aria-labelledby="planner-day" className="space-y-2"><h2 id="planner-day" className="text-sm font-medium text-muted-foreground">{selectedDay ? format(selectedDay, "EEEE, MMMM d") : t("selectDay")}</h2>
            {selectedDay && (dayItems.length + blogDay(selectedDay).length === 0 ? <p className="text-sm text-muted-foreground">{t("emptyDay")}</p> : <ul className="m-0 list-none space-y-2 p-0">{dayRows(dayItems, selectedDay)}</ul>)}</section></>
          : phone ? (items === null && !failed ? <Skeleton className="h-64 w-full" /> : agenda)
          : <div className="overflow-hidden rounded-xl border bg-card"><div tabIndex={0} role="region" aria-label={t("calendarScroll")} className="max-h-[42rem] overflow-y-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"><WeekView currentDate={weekStart} events={events} label={t("weekGrid")} overlap={{ moreText: (count) => t("overlapMore", { count }), moreLabel: (count) => t("overlapLabel", { count }), title: t("overlapTitle"), renderRow: overlapRow }} hourHeight={104} dayHead="stacked" renderChip={weekChip} onEventSelect={(event) => { const copy = copyById.get(event.id); if (copy) { router.push(`/workspaces/${tenantId}/blog/${copy.postId}`); return; } const article = articleById.get(event.id); if (article) { router.push(`/workspaces/${tenantId}/blog/${article.id}`); return; } const item = byId.get(event.id); if (item) setDetail(item); }} onDropAt={dropAt} openAt={openAt} /></div></div>}
  </div>
    {beside && <aside aria-label={t("draftsTitle")} className="min-w-0 space-y-2 rounded-xl border bg-muted/30 p-3"><h2 className="text-sm font-semibold">{t("draftsTitle")}</h2>{drafts}</aside>}
  </div>;

  const newSchedule = () => { setManageNew(true); setManageOpen(true); };
  const moveText = action?.kind === "move" || action?.kind === "place" ? formatWhen(action.iso, zone, locale) : "";
  const coveredDrafts = new Set(entries.flatMap((entry) => entry.approval && entry.kind === "post" ? entry.items.map((item) => item.draftId) : []));
  const overlays = <>
    <Sheet open={waitingOpen && approvals.length > 0} onOpenChange={setWaitingOpen}><SheetContent className="w-full overflow-y-auto sm:max-w-md" aria-describedby={undefined} data-testid="waiting-sheet">
      <SheetHeader><SheetTitle>{t("waiting")}</SheetTitle></SheetHeader>
      <ul className="m-0 list-none space-y-3 p-4 pt-0">
        {entries.filter((entry) => entry.approval).map((entry) => <li key={entry.id}><PlannerCard tenantId={tenantId} entry={entry} zone={zone} busy={deciding} onOpen={() => openEntry(entry)} onApprove={() => void approveEntry(entry)} onDecline={() => setDeclining(entry)} /></li>)}
        {data.drafts.flatMap((draft) => { const approval = approvals.find((one) => one.draftId === draft.id); if (!approval || coveredDrafts.has(draft.id)) return [];
          const entry: PlannerEntry = { kind: "post", id: draft.id, at: draft.updatedAt, text: draft.summary, status: "draft", platforms: data.connections.filter((connection) => draft.connectionIds.includes(connection.id)).map((connection) => connection.platform), mediaFileId: null, approval, items: [] };
          return [<li key={draft.id}><PlannerCard tenantId={tenantId} entry={entry} zone={zone} busy={deciding} onOpen={() => router.push(`/workspaces/${tenantId}/social/compose?draft=${draft.id}`)} onApprove={() => void approveEntry(entry)} onDecline={() => setDeclining(entry)} /></li>]; })}
      </ul>
    </SheetContent></Sheet>
    <DeclineDialog open={declining !== null} onOpenChange={(open) => { if (!open) setDeclining(null); }} onDecline={declineEntry} />
    <ScheduleManager key={manageNew ? "new" : "list"} tenantId={tenantId} open={manageOpen} onOpenChange={(open) => { setManageOpen(open); if (!open) setManageNew(false); }} schedules={data.schedules} onChanged={data.reload} startNew={manageNew} closeOnSave={manageNew} />
    <PostDialog key={detail?.id} tenantId={tenantId} item={detail} onClose={() => setDetail(null)} connections={data.connections} zone={zone}
      onReschedule={(item) => { setDetail(null); setAction({ kind: "reschedule", items: [item], whole: false }); }} onCancel={(item) => { setDetail(null); setAction({ kind: "cancel", item }); }}
      onDuplicate={(item) => { setDetail(null); void duplicate(item.draftId!, item.version); }} onRetry={(draft, deliveryId, version) => void retry(draft, deliveryId, version)} />
    {action?.kind === "reschedule" && <ScheduleDialog open onOpenChange={(open) => { if (!open) setAction(null); }} title={t("rescheduleTitle")} confirmLabel={t("moveConfirm")} onNew={newSchedule} schedules={data.schedules} scheduleId={schedule || undefined}
      initialIso={action.items[0].at} initialZone={zoneOf(action.items[0])} onConfirm={(target) => action.whole ? applyWhole(action.items, target) : applyMove(action.items[0], target)} />}
    {action?.kind === "scheduleDraft" && <ScheduleDialog open onOpenChange={(open) => { if (!open) setAction(null); }} title={t("scheduleDraftTitle")} confirmLabel={t("scheduleConfirm")} onNew={newSchedule} schedules={data.schedules} scheduleId={schedule || undefined}
      onConfirm={(target) => place({ id: action.draft.id, version: action.draft.version }, target)} />}
    <ConfirmDialog open={action?.kind === "cancel"} onOpenChange={(open) => { if (!open) setAction(null); }} tone="destructive" title={t("cancelTitle")} description={t("cancelBody")} confirmLabel={t("cancelConfirm")} cancelLabel={t("keep")}
      onConfirm={async () => { if (action?.kind === "cancel") await cancelPost(action.item); }} />
    <ConfirmDialog open={action?.kind === "move" || action?.kind === "place"} onOpenChange={(open) => { if (!open) setAction(null); }} tone="neutral" title={action?.kind === "place" ? t("placeTitle") : t("moveTitle")} description={action?.kind === "place" ? t("placeBody", { time: moveText }) : t("moveBody", { time: moveText })}
      confirmLabel={action?.kind === "place" ? t("scheduleConfirm") : t("moveConfirm")} cancelLabel={t("keep")}
      onConfirm={async () => { if (action?.kind === "move") await applyMove(action.item, { kind: "time", scheduledFor: action.iso, timezone: zone }); else if (action?.kind === "place") await place(action.draft, { kind: "time", scheduledFor: action.iso, timezone: zone }); }} />
  </>;

  // Phones (below 1024px): the prototype's Publish and Scheduled pages over the same data, actions and dialogs (Harvest Mobile M7). Each card opens the post dialog.
  if (mobile && view === "calendar") {
    const shownDay = pickedDay && weekDays.some((day) => isSameDay(day, pickedDay)) ? pickedDay : agendaDay;
    const pickDay = (day: Date) => { setPickedDay(day); const monday = startOfWeek(day, { weekStartsOn: 1 }); if (!isSameDay(monday, weekStart)) setParam({ mode: "week", week: format(monday, "yyyy-MM-dd") }); };
    return <>
      <PlannerPhone tenantId={tenantId} zone={zone} weekStart={weekStart} day={shownDay} onDay={pickDay} entries={entries} loading={items === null && !failed} failed={failed}
        filters={filterFields} backHref={`/workspaces/${tenantId}/social/publish`} writeHref={(day) => `/workspaces/${tenantId}/social/compose?on=${format(day, "yyyy-MM-dd")}${schedule ? `&schedule=${schedule}` : ""}`}
        onOpen={openEntry} busy={deciding} onApprove={(entry) => void approveEntry(entry)} onDecline={setDeclining}
        menu={<><DropdownMenuItem className="min-h-11" onSelect={() => setParam({ view: "queue" })}>{t("list")}</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" onSelect={() => setDraftsOpen(true)}><FileText aria-hidden="true" />{t("draftsMenu", { count: data.drafts.length })}</DropdownMenuItem>
          {approvals.length > 0 && <DropdownMenuItem className="min-h-11" onSelect={() => setWaitingOpen(true)}>{t("waitingCount", { count: approvals.length })}</DropdownMenuItem>}
          {moreItems}</>} />
      {draftsSheet}
      {overlays}
    </>;
  }
  if (mobile) {
    const newPostHref = `/workspaces/${tenantId}/social/compose${schedule ? `?schedule=${schedule}` : ""}`;
    const days = { today: t("today"), yesterday: phoneText("yesterday"), tomorrow: t("tomorrow") };
    const phoneCard = (entry: PlannerItem[], kind: "scheduled" | "sent" | "attention") => { const first = entry[0];
      const badge = kind === "sent" ? <StatusBadge tone="success" label={t("sent")} /> : kind === "attention" ? <StatusBadge tone="danger" label={status(first.status)} />
        : <StatusBadge tone="info" icon={Clock3} label={t("scheduled")} />;
      return <PhonePostCard key={`${first.id}-${kind}`} kind={kind} testId={kind === "sent" ? "sent-item" : "queue-item"} when={cardWhen(first.at, zoneOf(first), locale, days)}
        badge={badge} text={first.summary || t("noText")} glyphs={logos(entry)} onOpen={() => setDetail(first)} openLabel={t("postTitle")}
        footer={(kind === "attention" || entry.some((item) => item.status !== first.status)) ? destinations(entry) : undefined} />; };
    const schedules = { schedules: data.schedules, schedule, onSchedule: (id: string) => setParam({ schedule: id }), onNewSchedule: () => { setManageNew(true); setManageOpen(true); }, onManage: () => setManageOpen(true) };
    return <>
      {view === "publish"
        ? <PhonePublish tenantId={tenantId} zone={zone} {...schedules} connections={data.connections} drafts={data.drafts} newPostHref={newPostHref} />
        : unified
        ? <PhoneQueueUnified tenantId={tenantId} zone={zone} schedules={data.schedules} schedule={schedule} onSchedule={schedules.onSchedule} onManage={schedules.onManage}
            connections={data.connections} drafts={data.drafts} newPostHref={newPostHref}
            items={items === null ? null : visible} failed={failed} upcoming={upcoming} attention={attention} sent={sent} onOpenPost={setDetail} />
        : <PhoneQueue {...schedules} draftCount={data.drafts.length} onDrafts={() => setDraftsOpen(true)} newPostHref={newPostHref}
          items={items === null ? null : visible} failed={failed} upcoming={upcoming} attention={attention} sent={sent} renderCard={phoneCard} />}
      <Sheet open={draftsOpen} onOpenChange={setDraftsOpen}><SheetContent side="bottom" className="max-h-[92dvh] overflow-y-auto rounded-t-[25px] px-4 pb-[max(1rem,env(safe-area-inset-bottom))]" aria-describedby={undefined} data-testid="phone-drafts-sheet">
        <SheetHeader className="px-0"><SheetTitle className="text-[17px]">{t("draftsTitle")}</SheetTitle></SheetHeader>
        <PhoneDraftList tenantId={tenantId} drafts={data.drafts} connections={data.connections} zone={zone} />
      </SheetContent></Sheet>
      {overlays}
    </>;
  }
  return <div className="min-w-0 space-y-4">
    {desktopHeader}
    {view === "queue" ? queueBody : calendarBody}
    {draftsSheet}
    {overlays}
  </div>;
}

/** One post's dialog: the text, every destination with its own result (and a retry for the failed ones that can be retried), and the actions. */
function PostDialog({ tenantId, item, onClose, connections, zone, onReschedule, onCancel, onDuplicate, onRetry }: {
  tenantId: string; item: PlannerItem | null; onClose: () => void; connections: Parameters<typeof DeliveryResults>[0]["connections"]; zone: string;
  onReschedule: (item: PlannerItem) => void; onCancel: (item: PlannerItem) => void; onDuplicate: (item: PlannerItem) => void; onRetry: (draft: DraftView, deliveryId: string, version: number) => void;
}) {
  const t = useTranslations("SocialPublish.planner"), locale = useLocale(), api = useMemo(() => socialApi(tenantId), [tenantId]);
  const [draft, setDraft] = useState<DraftView | null>(null), id = useRef<string | null>(null);
  useEffect(() => {
    if (!item?.draftId) return;
    id.current = item.draftId;
    void api.draft(item.draftId).then(({ draft: fresh }) => { if (id.current === fresh.id) setDraft(fresh); }).catch(() => undefined);
  }, [api, item]);
  if (!item) return null;
  const canMove = (item.status === "queued" || item.status === "scheduled") && item.draftId !== null, canCancel = item.draftId !== null && ["queued", "scheduled", "failed"].includes(item.status);
  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" data-testid="post-dialog">
      <DialogHeader><DialogTitle>{t("postTitle")}</DialogTitle><DialogDescription>{joinParts([formatWhen(item.at, item.displayTimezone || zone, locale), item.displayTimezone || zone])}</DialogDescription></DialogHeader>
      <p className="whitespace-pre-wrap break-words text-sm">{draft?.document.content || item.summary || t("noText")}</p>
      {draft ? <DeliveryResults deliveries={draft.destinations} connections={connections} onRetry={(delivery) => onRetry(draft, delivery.id, delivery.version)} /> : <Skeleton className="h-16 w-full" />}
      <DialogFooter className="gap-2 sm:gap-2">
        {canMove && <Button type="button" variant="outline" size="responsive" onClick={() => onReschedule(item)}><CalendarClock aria-hidden="true" />{t("moveThis")}</Button>}
        {item.draftId && <Button type="button" variant="outline" size="responsive" onClick={() => onDuplicate(item)}><Copy aria-hidden="true" />{t("duplicate")}</Button>}
        {canCancel && <Button type="button" variant="outline" size="responsive" onClick={() => onCancel(item)}><XCircle aria-hidden="true" />{t("cancel")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
