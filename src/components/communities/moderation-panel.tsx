/** Derived from Shadcn UI Kit item tables14 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 3 and Kit PR 7). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { MemberInitials } from "@/components/communities/member-initials";
import { MemberSearch } from "@/components/communities/member-search";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { ChevronRight, FileText, Flag, History, Hourglass, MessageCircle, MoreHorizontal, Scale, Search, User, Users, type LucideIcon, MessageSquareWarning, Clock, Volume2, UserX, UserCheck, Check, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useCrmRequest } from "@/components/crm/request";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneTone } from "@/lib/phone-apps";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { cn } from "@/lib/utils";
import { activeTab } from "@/lib/community-members";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canActOn, canDecideAppeal, communityRank, moderationLimits, muteDays } from "@/lib/moderation";
import type { AppealItem, HeldItem, HistoryEntry, ModerationMember, QueueItem } from "@/server/community-moderation";
import { DmReportSheet, type DmReport } from "./dm-report-sheet";
import { moderationCard, PhoneAnswer, PhoneItemCard, PhoneMemberRow, PhoneMemberSheet } from "./moderation-phone";
import { EditHistory } from "./edit-history";

import type { ChatHeld } from "@/lib/chat-view";
import { searchIncludes } from "@/lib/search-fold";

type Props = { slug: string; me: string; role: string; queue: QueueItem[]; held: HeldItem[]; chatHeld?: ChatHeld[]; members: ModerationMember[]; history: HistoryEntry[]; appeals: AppealItem[]; dmReports?: DmReport[]; /** There are more members than were read. */ moreMembers?: boolean; /** The server search in force. */ memberQuery?: string };

/** C12a: the hosts' moderation page. Studio Admin style: tabs, tables, a review sheet and row menus. */
export function ModerationPanel({ slug, me, role, queue, held, chatHeld, members, history, appeals, dmReports = [], moreMembers = false, memberQuery = "" }: Props) {
  const t = useTranslations("Moderation"), ks = useTranslations("CommunityScreens.moderation"), format = useFormatter(), moment = useMoment(), request = useCrmRequest(), router = useRouter();
  const [heldSource, setHeldSource] = useState("forum"), phone = useMediaQuery("(max-width: 767.98px)"), [acting, setActing] = useState<string | null>(null), [dmReviewing, setDmReviewing] = useState<string | null>(null);
  const [tab, setTab] = useState(memberQuery ? "members" : "reports"), [reviewing, setReviewing] = useState<string | null>(null), [search, setSearch] = useState("");
  const [banning, setBanning] = useState<ModerationMember | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [warning, setWarning] = useState<ModerationMember | null>(null), [warnReason, setWarnReason] = useState("");
  const [appealId, setAppealId] = useState<string | null>(null), [appealReply, setAppealReply] = useState("");
  const base = `/api/communities/${slug}/moderation`, date = (d: Date | string) => format.dateTime(new Date(d), { dateStyle: "medium" });
  async function act(path: string, body: unknown, after?: () => void) {
    setBusy(true); setError("");
    const result = await request(path, { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return false; }
    after?.(); router.refresh();
    return true;
  }
  const current = queue.find((q) => q.reportId === reviewing) ?? null, currentAppeal = appeals.find((x) => x.id === appealId) ?? null, openAppeals = appeals.filter((x) => x.status === "open").length;
  const itemLabel = (i: { targetType: string; title: string; excerpt: string }) => (i.targetType === "comment" || i.targetType === "message") ? i.excerpt : i.title;
  const postHref = (postId: string | null) => postId ? `/communities/${slug}/posts/${postId}` : null;
  const visibleMembers = members.filter((m) => moreMembers || memberQuery || searchIncludes(m.name, search));
  // A community too big to read at once: one box, and it asks the server.
  const everyone = (moreMembers || memberQuery) && <div className="space-y-2" data-member-everyone="">
    <MemberSearch action={`/communities/${slug}/moderation`} query={memberQuery} />
    {moreMembers && <p className="text-sm text-muted-foreground">{t("membersCut", { count: members.length })}</p>}
  </div>;

  const emptyState = (key: string, icon: LucideIcon) => <EmptyState icon={icon} size="compact" title={t(key as "emptyReports")} />;
  const actionsHeader = { header: t("actions"), srOnlyHeader: true, align: "end", card: "actions" } as const;

  // Reports: type tabs (the queue is already one list per report; tabs only narrow it).
  const reportTypes = ["post", "comment", "member", "message"] as const, [reportType, setReportType] = useState("all");
  const openReports = queue.length + dmReports.length;
  const reportTabs = [{ value: "all", label: ks("all"), count: openReports }, ...reportTypes.filter((type) => queue.some((q) => q.targetType === type))
    .map((type) => ({ value: type, label: ks(`types.${type}` as "types.post"), count: queue.filter((q) => q.targetType === type).length })),
    ...(dmReports.length ? [{ value: "dm", label: t("dm.title"), count: dmReports.length }] : [])];
  const reportActive = activeTab(reportTabs, reportType);
  const reportColumns: DataTableColumn[] = [{ id: "item", header: t("item"), card: "title", className: "max-w-72" }, { id: "type", header: t("type") }, { id: "reasons", header: t("reasons") },
    { id: "reports", header: t("reports"), align: "end" }, { id: "first", header: t("firstReported") }, { id: "actions", ...actionsHeader }];
  const reportRows: DataTableRow[] = queue.filter((q) => reportActive === "all" || q.targetType === reportActive).map((q) => ({ id: q.reportId, label: itemLabel(q) || t("unavailable"), cells: {
    item: <span className="line-clamp-2 break-words">{itemLabel(q) || t("unavailable")}</span>,
    type: <Badge variant="outline">{t(`targets.${q.targetType}`)}</Badge>,
    reasons: <div className="flex flex-wrap gap-1">{q.reasons.map((r) => <Badge key={r} variant="secondary">{t(`reasonLabels.${r}`)}</Badge>)}</div>,
    reports: <span className="tabular-nums">{q.reports}</span>, first: <span className="whitespace-nowrap">{date(q.firstReportedAt)}</span>,
    actions: <Button variant="outline" className="min-h-11" onClick={() => setReviewing(q.reportId)} aria-label={t("reviewNamed", { name: itemLabel(q) || t(`targets.${q.targetType}`) })}>{t("review")}</Button>,
  } }));
  // Reported private messages: the words stay closed until a host opens one.
  const dmRows: DataTableRow[] = dmReports.filter(() => reportActive === "all" || reportActive === "dm").map((r) => ({ id: r.id, label: t("dm.title"), cells: {
    item: <span>{t("dm.title")}</span>, type: null, reasons: <Badge variant="secondary">{t(`reasonLabels.${r.reason}`)}</Badge>,
    reports: <span className="tabular-nums">{format.number(1)}</span>, first: <span className="whitespace-nowrap">{date(r.createdAt)}</span>,
    actions: <Button variant="outline" className="min-h-11" onClick={() => setDmReviewing(r.id)} aria-label={t("dm.reviewFrom", { name: r.reporterName?.trim() || t("unnamed") })}>{t("review")}</Button>,
  } }));

  // The Type column says nothing where every row already names its type.
  const shownReportColumns = queue.length === 0 ? reportColumns.filter((column) => column.id !== "type") : reportColumns;
  // Phones: one soft list of every kind of report, open or done (the approved drawing), in place of the table.
  const tiles: Record<string, { icon: LucideIcon; tone: PhoneTone }> = { dm: { icon: MessageCircle, tone: "rose" }, post: { icon: FileText, tone: "orange" }, comment: { icon: MessageCircle, tone: "orange" },
    message: { icon: MessageCircle, tone: "green" }, member: { icon: User, tone: "violet" } };
  const reported = (at: Date | string) => moment(new Date(at), { day: "numeric", month: "short" });
  const decided = history.filter((h) => h.action.startsWith("report"));
  const line = "flex min-h-16 w-full items-center gap-3 px-3 py-2 text-start";
  const where = (type: string, at: Date | string) => t("where", { place: t(`targets.${type}` as "targets.post"), when: reported(at) });
  // One of the two layouts is in the page at a time, so no field or button is there twice.
  const phoneReports = <div className="space-y-3" data-phone-reports="">
    {openReports === 0 ? emptyState("emptyReports", Flag) : <ul className="grid gap-3" aria-label={t("tabs.reports")}>
      {queue.map((q) => { const who = q.authorId ? q.authorName?.trim() || t("unnamed") : t("formerMember"); return <PhoneItemCard key={q.reportId} name={who} face={q.authorId ? q.authorName ?? "" : ""} where={where(q.targetType, q.firstReportedAt)}
        badge={t("reportBadge", { reason: q.reasons.map((r) => t(`reasonLabels.${r}`)).join(", "), count: q.reports })} text={itemLabel(q)}
        open={() => setReviewing(q.reportId)} openLabel={t("reviewNamed", { name: itemLabel(q) || t(`targets.${q.targetType}`) })}>
        {q.targetType === "member"
          ? <PhoneAnswer disabled={false} onClick={() => { setSearch(q.authorName ?? ""); setTab("members"); }}>{t("manageMember")}</PhoneAnswer>
          : <><PhoneAnswer disabled={busy} onClick={() => void act(`${base}/reports/${q.reportId}`, { decision: "keep" })}>{t("keep")}</PhoneAnswer>
            <PhoneAnswer main disabled={busy || q.removed} onClick={() => void act(`${base}/reports/${q.reportId}`, { decision: "remove" })}>{t("remove")}</PhoneAnswer></>}
      </PhoneItemCard>; })}
      {dmReports.map((r) => <li key={r.id} className={moderationCard}>
        <button type="button" aria-label={t("dm.reviewFrom", { name: r.reporterName?.trim() || t("unnamed") })} onClick={() => setDmReviewing(r.id)} className={cn(line, "outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50")}>
          <AppTile app={tiles.dm} className="size-9" />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{t("dm.title")}</span><span className="block truncate text-xs text-muted-foreground" suppressHydrationWarning>{t("reportedWhen", { reason: t(`reasonLabels.${r.reason}`), when: reported(r.createdAt) })}</span></span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" /></button></li>)}
    </ul>}
    {decided.length > 0 && <><h3 className="px-1 pt-1 text-sm font-medium text-muted-foreground">{t("decided")}</h3><ul className={moderationCard} aria-label={t("decided")}>
      {decided.slice(0, 10).map((h) => <li key={h.id} className="border-b border-[var(--hv-row-line)] last:border-b-0"><div className={line}>
        <AppTile app={h.action === "report_remove" ? { icon: Trash2, tone: "slate" } : { icon: Check, tone: "green" }} className="size-9" />
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium break-words">{t(`history.${h.action}` as "history.ban", { days: Number(h.detail.days ?? 0) })}</span>
          <span className="block text-xs text-muted-foreground" suppressHydrationWarning>{moment(new Date(h.createdAt), { dateStyle: "medium" })}</span></span></div></li>)}
    </ul></>}
  </div>;

  const waiting = [...held.map((h) => ({ id: h.id, name: h.authorId ? h.authorName?.trim() || t("unnamed") : t("formerMember"), face: h.authorId ? h.authorName ?? "" : "", where: where(h.targetType, h.heldAt), badge: t(`heldReasons.${h.reason}`), text: itemLabel(h),
    send: (decision: "approve" | "reject") => act(`${base}/held`, { targetType: h.targetType, id: h.id, decision }) })),
  ...(chatHeld ?? []).map((item) => ({ id: item.id, name: (item.author_id && members.find((member) => member.userId === item.author_id)?.name) || t("formerMember"), face: (item.author_id && members.find((member) => member.userId === item.author_id)?.name) || "", where: where("message", item.held_at), badge: t("heldReasons.banned_word"), text: item.excerpt,
    send: (decision: "approve" | "reject") => act(`/api/communities/${slug}/chat/messages/${item.id}/moderate`, { action: decision }) }))];
  const phoneHeld = <div data-phone-held="">{waiting.length === 0 ? emptyState("emptyHeld", Hourglass) : <ul className="grid gap-3" aria-label={t("tabs.held")}>
    {waiting.map((item) => <PhoneItemCard key={item.id} name={item.name} face={item.face} where={item.where} badge={item.badge} text={item.text}>
      <PhoneAnswer disabled={busy} label={t("rejectNamed", { name: item.text })} onClick={() => void item.send("reject")}>{t("reject")}</PhoneAnswer>
      <PhoneAnswer main disabled={busy} label={t("approveNamed", { name: item.text })} onClick={() => void item.send("approve")}>{t("approve")}</PhoneAnswer>
    </PhoneItemCard>)}
  </ul>}</div>;

  const standing = (m: ModerationMember) => m.status === "banned" ? t("banned") : m.mutedUntil ? t("mutedUntil", { date: moment(new Date(m.mutedUntil), { dateStyle: "medium" }) }) : "";
  const mayActOn = (m: ModerationMember) => canActOn(role, m.role, m.userId === me), mayUnban = (m: ModerationMember) => m.status === "banned" && communityRank(role) >= 2 && m.userId !== me;
  const person = members.find((m) => m.userId === acting) ?? null;

  const heldColumns: DataTableColumn[] = [{ id: "item", header: t("item"), card: "title", className: "max-w-72" }, { id: "author", header: t("author") }, { id: "why", header: t("why") },
    { id: "date", header: t("date") }, { id: "actions", ...actionsHeader }];
  const forumHeldRows: DataTableRow[] = held.map((h) => { const label = itemLabel(h), href = postHref(h.postId); return { id: h.id, label, cells: {
    item: <div className="space-y-1"><Badge variant="outline">{t(`targets.${h.targetType}`)}</Badge>
      {href ? <Link href={href} prefetch={false} className="line-clamp-2 block break-words hover:underline">{label}</Link> : <span className="line-clamp-2 break-words">{label}</span>}</div>,
    author: h.authorId ? h.authorName?.trim() || t("unnamed") : t("formerMember"), why: <Badge variant="secondary">{t(`heldReasons.${h.reason}`)}</Badge>, date: <span className="whitespace-nowrap">{date(h.heldAt)}</span>,
    actions: <div className="flex justify-end gap-2">
      <Button className="min-h-11" disabled={busy} aria-label={t("approveNamed", { name: label })} onClick={() => void act(`${base}/held`, { targetType: h.targetType, id: h.id, decision: "approve" })}>{t("approve")}</Button>
      <Button variant="outline" className="min-h-11" disabled={busy} aria-label={t("rejectNamed", { name: label })} onClick={() => void act(`${base}/held`, { targetType: h.targetType, id: h.id, decision: "reject" })}>{t("reject")}</Button></div>,
  } }; });

  const chat = useTranslations("CommunityChat");
  const chatHeldRows: DataTableRow[] = (chatHeld ?? []).map(item => {
    const label = item.excerpt;
    const href = `/communities/${slug}/chat?channel=${item.channel_id}`;
    const endpoint = `/api/communities/${slug}/chat/messages/${item.id}/moderate`;
    return { id: item.id, label, cells: {
      item: <Link href={href} prefetch={false} className="line-clamp-2 break-words hover:underline">{label}</Link>,
      author: item.author_id ? members.find(member => member.userId === item.author_id)?.name || t("unnamed") : t("formerMember"),
      why: <Badge variant="secondary">{t("heldReasons.banned_word")}</Badge>,
      date: date(item.held_at),
      actions: <div className="flex flex-wrap justify-end gap-2">
        <Button className="min-h-11" disabled={busy} onClick={() => void act(endpoint, { action: "approve" })}>{t("approve")}</Button>
        <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(endpoint, { action: "reject" })}>{t("reject")}</Button>
      </div>,
    } };
  });

  const memberColumns: DataTableColumn[] = [{ id: "name", header: t("name"), card: "title" }, { id: "role", header: t("role") }, { id: "status", header: t("status") },
    { id: "warnings", header: t("warnings"), align: "end" }, { id: "actions", ...actionsHeader }];
  const memberRows: DataTableRow[] = visibleMembers.map((m) => { const name = m.name.trim() || t("unnamed"), allowed = canActOn(role, m.role, m.userId === me);
    const canUnban = m.status === "banned" && communityRank(role) >= 2 && m.userId !== me; return { id: m.userId, label: name, cells: {
    name: <span className="flex min-w-0 items-center gap-3"><Avatar><AvatarFallback aria-hidden="true"><MemberInitials name={m.name} /></AvatarFallback></Avatar><span className="min-w-0 break-words font-medium">{name}</span></span>,
    role: t(`roles.${m.role}` as "roles.member"),
    status: m.status === "banned" ? <Badge variant="destructive">{t("banned")}</Badge>
      : m.mutedUntil ? <Badge variant="secondary" className="h-auto whitespace-normal">{t("mutedUntil", { date: moment(new Date(m.mutedUntil), { dateStyle: "medium", timeStyle: "short" }) })}</Badge>
      : <Badge variant="outline">{t("active")}</Badge>,
    warnings: <span className="tabular-nums">{m.warnings}</span>,
    actions: (allowed || canUnban) ? <DropdownMenu><DropdownMenuTrigger asChild>
      <Button variant="ghost" size="icon" className="size-11" disabled={busy} aria-label={t("actionsFor", { name })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {m.status === "active" && allowed && <>
          <DropdownMenuItem className="min-h-11" onSelect={() => { setError(""); setWarning(m); setWarnReason(""); }}><MessageSquareWarning aria-hidden="true" />{t("warn")}</DropdownMenuItem>
          {muteDays.map((days) => <DropdownMenuItem key={days} className="min-h-11" onSelect={() => void act(`${base}/members`, { userId: m.userId, action: "mute", days })}><Clock aria-hidden="true" />{t("mute", { days })}</DropdownMenuItem>)}
          {m.mutedUntil && <DropdownMenuItem className="min-h-11" onSelect={() => void act(`${base}/members`, { userId: m.userId, action: "unmute" })}><Volume2 aria-hidden="true" />{t("unmute")}</DropdownMenuItem>}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setBanning(m)}><UserX aria-hidden="true" />{t("ban")}</DropdownMenuItem></>}
        {canUnban && <DropdownMenuItem className="min-h-11" onSelect={() => void act(`${base}/members`, { userId: m.userId, action: "unban" })}><UserCheck aria-hidden="true" />{t("unban")}</DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu> : null,
  } }; });

  const [appealFilter, setAppealFilter] = useState("all");
  const appealTabs = [{ value: "all", label: ks("all"), count: appeals.length }, { value: "open", label: t("appealStatus.open"), count: openAppeals }, { value: "closed", label: ks("resolved"), count: appeals.length - openAppeals }];
  const appealColumns: DataTableColumn[] = [{ id: "name", header: t("name"), card: "title" }, { id: "message", header: t("appealMessage"), className: "max-w-72" }, { id: "status", header: t("status") },
    { id: "date", header: t("date") }, { id: "actions", ...actionsHeader }];
  const appealRows: DataTableRow[] = appeals.filter((x) => appealFilter === "all" || (appealFilter === "open") === (x.status === "open")).map((x) => { const name = x.name?.trim() || t("unnamed"); return { id: x.id, label: name, cells: {
    name: <span className="font-medium">{name}</span>, message: <span className="line-clamp-2 break-words">{x.message}</span>,
    status: <Badge variant={x.status === "open" ? "secondary" : "outline"}>{t(`appealStatus.${x.status}`)}</Badge>, date: <span className="whitespace-nowrap">{date(x.createdAt)}</span>,
    actions: <Button variant={x.status === "open" ? "default" : "outline"} className="min-h-11" aria-label={t("reviewNamed", { name })} onClick={() => { setAppealId(x.id); setAppealReply(""); }}>{t("review")}</Button>,
  } }; });

  const historyColumns: DataTableColumn[] = [{ id: "date", header: t("date"), className: "whitespace-normal" }, { id: "host", header: t("host"), className: "whitespace-normal" },
    { id: "action", header: t("action"), card: "title", className: "whitespace-normal" }, { id: "subject", header: t("subject"), className: "whitespace-normal" }];
  const historyRows: DataTableRow[] = history.map((h) => ({ id: h.id, label: t(`history.${h.action}` as "history.ban", { days: Number(h.detail.days ?? 0) }), cells: {
    date: moment(new Date(h.createdAt), { dateStyle: "medium", timeStyle: "short" }), host: h.actorName === null ? t("formerMember") : h.actorName.trim() || t("unnamed"),
    action: t(`history.${h.action}` as "history.ban", { days: Number(h.detail.days ?? 0) }),
    subject: t("subjectWithType", { name: h.subjectName?.trim() || t("unnamed"), type: t(`targets.${h.targetType}` as "targets.post") }),
  } }));

  return <div className="min-w-0 space-y-4 p-4 lg:p-6">
    <h2 className="text-xl font-semibold max-lg:hidden">{t("title")}</h2>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="reports">{t("tabs.reports")}{openReports > 0 && <Badge variant="secondary" className="ml-1">{openReports}</Badge>}</TabsTrigger>
        <TabsTrigger value="held">{t("tabs.held")}{(held.length + (chatHeld?.length ?? 0)) > 0 && <Badge variant="secondary" className="ml-1">{held.length + (chatHeld?.length ?? 0)}</Badge>}</TabsTrigger>
        <TabsTrigger value="members">{t("tabs.members")}</TabsTrigger>
        <TabsTrigger value="appeals">{t("tabs.appeals")}{openAppeals > 0 && <Badge variant="secondary" className="ml-1">{openAppeals}</Badge>}</TabsTrigger>
        <TabsTrigger value="history">{t("tabs.history")}</TabsTrigger>
      </TabsList>

      <TabsContent value="reports" className="mt-4">{phone ? phoneReports : <DataTable label={t("tabs.reports")} columns={shownReportColumns} rows={[...reportRows, ...dmRows]}
        tabs={openReports > 0 ? { label: ks("reportTypes"), value: reportActive, onValueChange: setReportType, items: reportTabs } : undefined}
        empty={emptyState("emptyReports", Flag)} />}</TabsContent>

      <TabsContent value="held" className="mt-4">{phone ? phoneHeld : <DataTable label={t("tabs.held")} columns={heldColumns} rows={heldSource === "chat" ? chatHeldRows : forumHeldRows} empty={emptyState("emptyHeld", Hourglass)}
        tabs={chatHeld ? { label: chat("source"), value: heldSource, onValueChange: setHeldSource, items: [
          { value: "forum", label: chat("forumSource"), count: held.length }, { value: "chat", label: chat("chatSource"), count: chatHeld.length },
        ] } : undefined} />}</TabsContent>

      <TabsContent value="members" className="mt-4 space-y-3">{everyone}
        {phone ? <div className="space-y-3" data-phone-members="">
          {!everyone && <InputGroup className="min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} /></InputGroup>}
          {visibleMembers.length === 0 ? emptyState("emptyMembers", Users) : <ul className={moderationCard} aria-label={t("tabs.members")}>
            {visibleMembers.map((m) => { const name = m.name.trim() || t("unnamed"); return <PhoneMemberRow key={m.userId} name={name} face={m.name} detail={[t(`roles.${m.role}` as "roles.member"), standing(m)].filter(Boolean).join(" · ")}
              label={t("actionsFor", { name })} onOpen={(m.status === "active" && mayActOn(m)) || mayUnban(m) ? () => setActing(m.userId) : undefined} />; })}
          </ul>}
        </div> : <DataTable label={t("tabs.members")} columns={memberColumns} rows={memberRows} empty={emptyState("emptyMembers", Users)}
        toolbar={everyone ? undefined : { search: <InputGroup className="min-h-11 lg:min-h-9"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput id="moderation-search" type="search" aria-label={t("search")} placeholder={t("search")} value={search} onChange={(e) => setSearch(e.target.value)} /></InputGroup> }} />}</TabsContent>

      <TabsContent value="appeals" className="mt-4"><DataTable label={t("tabs.appeals")} columns={appealColumns} rows={appealRows} empty={emptyState("emptyAppeals", Scale)}
        tabs={appeals.length > 0 ? { label: ks("appealStates"), value: appealFilter, onValueChange: setAppealFilter, items: appealTabs } : undefined} /></TabsContent>

      <TabsContent value="history" className="mt-4"><DataTable label={t("tabs.history")} columns={historyColumns} rows={historyRows} empty={emptyState("emptyHistory", History)} /></TabsContent>
    </Tabs>

    <PhoneMemberSheet member={person} allowed={person ? mayActOn(person) : false} canUnban={person ? mayUnban(person) : false} busy={busy} onClose={() => { setError(""); setActing(null); }} error={error}
      note={person ? [person.joinedAt ? t("joined", { date: date(person.joinedAt) }) : "", t("warnedBefore", { count: person.warnings }), t("hostsOnly")].filter(Boolean).join(" ") : ""}
      onMove={(move) => { if (person) void act(`${base}/members`, { userId: person.userId, ...move }); }}
      onWarn={async (reason) => person ? act(`${base}/warnings`, { userId: person.userId, reason }) : false}
      onRemove={() => setBanning(person)} />

    <Sheet open={current !== null} onOpenChange={(next) => { if (!next) setReviewing(null); }}>
      <SheetContent data-discard-guard="" className="w-full overflow-y-auto sm:max-w-lg">{current && <>
        <SheetHeader><SheetTitle>{t("reviewTitle")}</SheetTitle></SheetHeader>
        <div className="space-y-4 px-4">
          <div className="space-y-1"><Badge variant="outline">{t(`targets.${current.targetType}`)}</Badge>
            {current.title && <p className="font-medium break-words">{current.title}</p>}
            {current.excerpt && <p className="text-sm whitespace-pre-line break-words text-muted-foreground">{current.excerpt}</p>}
            {current.targetType !== "member" && <p className="text-sm">{t("byAuthor", { name: current.authorId ? current.authorName?.trim() || t("unnamed") : t("formerMember") })}</p>}
            {postHref(current.postId) && <Link href={postHref(current.postId)!} prefetch={false} className="inline-flex min-h-11 items-center text-sm underline">{t("openItem")}</Link>}
            {(current.targetType === "post" || current.targetType === "comment") && <div><EditHistory slug={slug} targetType={current.targetType} targetId={current.targetId} name={itemLabel(current) || t(`targets.${current.targetType}`)} /></div>}</div>
          <div className="space-y-2"><h3 className="text-sm font-medium">{t("reportsCount", { count: current.reports })}</h3>
            <div className="flex flex-wrap gap-1">{current.reasons.map((r) => <Badge key={r} variant="secondary">{t(`reasonLabels.${r}`)}</Badge>)}</div>
            {current.notes.length > 0 && <ul className="space-y-2">{current.notes.map((note, i) => <li key={i} className="rounded-md border p-2 text-sm break-words">{note}</li>)}</ul>}</div>
        </div>
        <SheetFooter className="flex-row flex-wrap">
          {current.targetType === "member"
            ? <Button variant="outline" className="min-h-11" onClick={() => { setSearch(current.authorName ?? ""); setTab("members"); setReviewing(null); }}>{t("manageMember")}</Button>
            : <Button variant="destructive" className="min-h-11" disabled={busy || current.removed} onClick={() => void act(`${base}/reports/${current.reportId}`, { decision: "remove" }, () => setReviewing(null))}>{t("remove")}</Button>}
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => void act(`${base}/reports/${current.reportId}`, { decision: "keep" }, () => setReviewing(null))}>{t("keep")}</Button>
        </SheetFooter></>}
      </SheetContent>
    </Sheet>

    <DmReportSheet slug={slug} report={dmReports.find((r) => r.id === dmReviewing) ?? null} onClose={() => setDmReviewing(null)} onDone={() => { setDmReviewing(null); router.refresh(); }} />

    <Sheet open={currentAppeal !== null} onOpenChange={(next) => { if (!next) setAppealId(null); }}>
      <SheetContent data-discard-guard="" className="w-full overflow-y-auto sm:max-w-lg">{currentAppeal && <>
        <SheetHeader><SheetTitle>{t("appealTitle")}</SheetTitle></SheetHeader>
        <div className="space-y-4 px-4">
          <div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><p className="font-medium break-words">{currentAppeal.name?.trim() || t("unnamed")}</p>
            <Badge variant={currentAppeal.status === "open" ? "secondary" : "outline"}>{t(`appealStatus.${currentAppeal.status}`)}</Badge></div>
            <p className="text-sm text-muted-foreground">{date(currentAppeal.createdAt)}</p>
            <p className="text-sm whitespace-pre-line break-words">{currentAppeal.message}</p></div>
          {currentAppeal.status === "open"
            ? <div className="space-y-2"><Label htmlFor="appeal-reply">{t("appealReply")}</Label>
              <Textarea id="appeal-reply" rows={3} value={appealReply} maxLength={moderationLimits.appealReply} onChange={(e) => setAppealReply(e.target.value)} /></div>
            : currentAppeal.reply && <div className="space-y-1"><h3 className="text-sm font-medium">{t("appealReply")}</h3><p className="text-sm whitespace-pre-line break-words">{currentAppeal.reply}</p></div>}
        </div>
        {currentAppeal.status === "open" && <SheetFooter className="flex-row flex-wrap">
          {canDecideAppeal(role, "approve") && <Button className="min-h-11" disabled={busy}
            onClick={() => void act(`${base}/appeals`, { appealId: currentAppeal.id, decision: "approve", ...(appealReply.trim() ? { reply: appealReply.trim() } : {}) }, () => setAppealId(null))}>{t("approveAppeal")}</Button>}
          <Button variant="outline" className="min-h-11" disabled={busy}
            onClick={() => void act(`${base}/appeals`, { appealId: currentAppeal.id, decision: "decline", ...(appealReply.trim() ? { reply: appealReply.trim() } : {}) }, () => setAppealId(null))}>{t("declineAppeal")}</Button>
        </SheetFooter>}</>}
      </SheetContent>
    </Sheet>

    <Dialog open={warning !== null} onOpenChange={(next) => { if (!next) setWarning(null); }}>
      <DialogContent data-discard-guard="" className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t("warnTitle", { name: warning?.name.trim() || t("unnamed") })}</DialogTitle></DialogHeader>
        <div className="space-y-2"><Label htmlFor="warn-reason">{t("warnReason")}</Label>
          <Textarea id="warn-reason" rows={4} value={warnReason} maxLength={moderationLimits.warning} onChange={(e) => setWarnReason(e.target.value)} /></div>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <DialogFooter><Button className="min-h-11" disabled={busy || !warnReason.trim()}
          onClick={() => { const m = warning; if (m) void act(`${base}/warnings`, { userId: m.userId, reason: warnReason.trim() }, () => setWarning(null)); }}>{t("warnSend")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={banning !== null} onOpenChange={(next) => { if (!next) setBanning(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>{t("banTitle", { name: banning?.name.trim() || t("unnamed") })}</AlertDialogTitle></AlertDialogHeader>
        <p className="text-sm text-muted-foreground">{t("banConsequence")}</p>
        <AlertDialogFooter><AlertDialogCancel className="min-h-11">{t("cancel")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11" onClick={() => { const m = banning; setBanning(null); if (m) void act(`${base}/members`, { userId: m.userId, action: "ban" }); }}>{t("ban")}</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}
