"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, HandHeart, Search, X } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { ChipRow } from "@/components/discover/discover-chips";
import { HomeGroup } from "@/components/home/home-group";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useRequest } from "@/hooks/use-request";
import { ServiceOrder } from "@/components/serving/service-order";
import { conflictKey, reminderDueAt, type RosterWarning } from "@/lib/volunteer-roster-ui";
import { notify } from "@/lib/toast";
import type { listPersonalServing } from "@/server/personal-serving";
import { readAgainIfReachable } from "@/hooks/use-once";

type Times = { startsAt: string; endsAt: string; cancelledAt: string | null };
type Shift = Omit<Awaited<ReturnType<typeof listPersonalServing>>[number], keyof Times> & Times
  & { /** Set once the service it belongs to is shared with its team. */ serviceId: string | null; confirmed: boolean; timeChanged: boolean; newDate: boolean; leads: boolean };

/**
 * Serving (missing-screens reference, Personal → Serving): only the person's own shifts from their ministries' volunteer rosters (founder, 22 Dec 2026: no
 * open shifts and no self sign-up in the free app), with All and Weekend chips, a search and a detail sheet (ask not to serve, which the ministry
 * answers). Times are shown in the ministry's time zone.
 */
export function ServingScreen({ shifts, intro }: { shifts: Shift[]; /** What waits for an answer, above the list (an invitation to serve). */ intro?: React.ReactNode }) {
  const router = useRouter(), request = useRequest(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const roster = useTranslations("Volunteers");
  // The shift the sheet shows stays on screen (with its message) even when a refresh takes it off the list.
  const [picked, setPicked] = useState<Shift | null>(null);
  const answers = useTranslations("ServingInvites");
  const t = useTranslations("MyServing"), shell = useTranslations("ComponentsAppShell"), format = useFormatter();
  const [folded, setFolded] = useState({ coming: false, past: false });
  const [filter, setFilter] = useState<"all" | "weekend">("all"), [text, setText] = useState(""), [openId, setOpenId] = useState<string | null>(null);
  const day = (shift: Shift) => format.dateTime(new Date(shift.startsAt), { weekday: "short", day: "numeric", month: "short", timeZone: shift.timeZone });
  const time = (iso: string, timeZone: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone });
  const weekend = (shift: Shift) => /^S/.test(new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: shift.timeZone }).format(new Date(shift.startsAt)));
  const wanted = text.trim().toLocaleLowerCase();
  const matches = (shift: Shift) => (filter === "all" || weekend(shift))
    && (!wanted || [shift.roleName, shift.title, shift.ministryName].some((value) => value.toLocaleLowerCase().includes(wanted)));
  const shown = shifts.filter(matches);
  const coming = shown.filter((shift) => shift.status !== "recent"), past = shown.filter((shift) => shift.status === "recent").reverse();
  const assigned = shifts.find((shift) => shift.id === openId) ?? null;
  const current = assigned && picked?.id === assigned.id ? { ...assigned, confirmed: assigned.confirmed || (picked.confirmed && !assigned.newDate) } : assigned ?? (openId ? picked : null);
  // A shift on now says only its times: the date is today, and the row has its Now badge.
  const when = (shift: Shift) => shift.status === "ongoing"
    ? t("onNow", { ministry: shift.ministryName, time: t("timeRange", { start: time(shift.startsAt, shift.timeZone), end: time(shift.endsAt, shift.timeZone) }) })
    : t("meta", { ministry: shift.ministryName, day: day(shift), time: time(shift.startsAt, shift.timeZone) });
  async function change(shift: Shift) {
    setBusy(true); setError("");
    const result = await request<{ warnings?: RosterWarning[] }>(`/api/workspaces/${shift.ministryId}/volunteers`, { method: "POST", body: { action: "decline", slotId: shift.slotId } });
    setBusy(false);
    if (!result.ok) {
      const failed = result.status === 409 ? roster(`errors.${conflictKey(result.details?.code)}`) : result.error;
      setError(failed); void readAgainIfReachable(() => router.refresh()); return failed;
    }
    const warning = result.data.warnings?.[0];
    if (warning) notify.info(roster("warned", { warning: roster(`warnings.${warning}`) })); else notify.success(t("requestSent"));
    setOpenId(null); router.refresh();
  }
  async function remind(shift: Shift) {
    setBusy(true); setError("");
    const result = await request<{ sent?: boolean }>(`/api/workspaces/${shift.ministryId}/volunteers`, { method: "POST", body: { action: "reminder", slotId: shift.slotId, dueAt: reminderDueAt(shift.startsAt) } });
    setBusy(false);
    if (!result.ok) { setError(result.error); void readAgainIfReachable(() => router.refresh()); return; }
    if (result.data.sent === false) notify.info(roster("shift.reminderAlready")); else notify.success(roster("shift.reminderSent"));
  }
  async function confirm(shift: Shift) {
    setBusy(true); setError("");
    const result = await request("/api/account/serving/invitations", { method: "PUT", body: { action: "confirm", ministryId: shift.ministryId, slotId: shift.slotId, startsAt: shift.startsAt } });
    setBusy(false);
    if (!result.ok) { setError(result.error); void readAgainIfReachable(() => router.refresh()); return; }
    setPicked({ ...shift, confirmed: true, timeChanged: false, newDate: false }); router.refresh();
  }
  const tile = phoneAppPresentation("serving");
  // The Home's foldable group (chevron and divider); an empty list says why inside it, so search, chips and heading stay on screen.
  const list = (id: "coming" | "past", title: string, rows: (Shift)[]) => <HomeGroup id={`serving-${id}`} title={title} open={!folded[id]} onOpenChange={(open) => setFolded((now) => ({ ...now, [id]: !open }))}>
    {rows.length === 0 ? <EmptyState icon={HandHeart} {...(shifts.length === 0 ? { illustration: "emptyServing" as const } : { className: "[&_[data-slot=empty-icon]]:max-lg:bg-[var(--hv-tile-rose)]" })} title={t(shifts.length === 0 ? "empty" : "emptyFiltered")} /> : <ul aria-label={title} className="flex flex-col divide-y divide-[var(--hv-line)]">{rows.map((shift) => { const key = shift.id, status = shift.status; return <ChatListRow key={key} active={null} onSelect={() => { setError(""); setPicked(shift); setOpenId(key); }}
      className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium" buttonProps={{ "data-testid": "serving-row", "data-status": status }}
      avatar={<AppTile app={tile} />} name={shift.roleName}
      preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{when(shift)}</span>}
      end={<span className="flex items-center gap-1.5">{shift.cancelledAt && <StatusBadge tone="danger" label={roster("shift.cancelled")} />}{!shift.cancelledAt && shift.serviceId && (shift.timeChanged || shift.newDate) && !shift.pending && <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{answers(shift.newDate ? "newDate" : "timeChanged")}</Badge>}{status === "ongoing" && !shift.cancelledAt && <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{t("now")}</Badge>}<ChevronRight className="text-muted-foreground size-4" aria-hidden="true" /></span>} />; })}</ul>}
  </HomeGroup>;
  const chips = (["all", "weekend"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  // The list screens' header (founder rule), as on Discover: the search sits in the band under the title, the chips under it.
  return <div className="space-y-4 [--phone-list-top:calc(env(safe-area-inset-top)+57px)]" data-phone-shell="list" data-unified-phone="" data-serving-root="">
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        <div role="search" {...phoneListSlot("lead")}>
          <InputGroup className="h-11 rounded-[12px]">
            <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11 [&::-webkit-search-cancel-button]:hidden" />
            {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => setText("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
          </InputGroup>
        </div>
        <div {...phoneListSlot("chips")} className="mb-0!"><ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {intro}
    {/* A shift shown above (a ministry the person serves without belonging to it) is not followed by "No shifts yet". */}
    <div className={shifts.length === 0 ? "[[data-serving-root]:has([data-serving-shift])_&]:hidden" : undefined}>
      {(coming.length > 0 || past.length === 0) && list("coming", t("yourShifts"), coming)}
      {past.length > 0 && list("past", t("pastShifts"), past)}
    </div>

    <PhoneSheet open={!!current} onOpenChange={(next) => { if (!next && !busy) { setOpenId(null); setError(""); } }}>
      {current && <PhoneSheetContent title={t("detailsTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-serving-detail>
        <div className="flex flex-col gap-3 pb-2">
          <div className="rounded-[15px] border border-[var(--hv-line)] bg-card p-4" data-serving-panel>
            <h2 className="text-[17px] font-semibold break-words">{current.roleName}</h2>
            <p className="text-muted-foreground mt-2 text-xs break-words">{t("meta", { ministry: current.ministryName, day: day(current), time: t("timeRange", { start: time(current.startsAt, current.timeZone), end: time(current.endsAt, current.timeZone) }) })}</p>
            {current.title && current.title !== current.roleName && <p className="text-muted-foreground mt-3 text-[13px] leading-relaxed break-words">{current.title}</p>}
          </div>
          {current.cancelledAt && <div role="status" className="space-y-1" data-serving-cancelled=""><p className="text-destructive text-sm font-semibold">{roster("shift.cancelled")}</p>
            {current.cancelMessage && <p className="text-sm break-words">{current.cancelMessage}</p>}</div>}
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {assigned?.pending && !current.cancelledAt && <p role="status" className="text-muted-foreground text-sm">{assigned.pending === "swap" ? t("swapPending") : t("declinePending")}</p>}
          {current.serviceId && !current.cancelledAt && <>
            {(current.timeChanged || (current.newDate && !current.confirmed)) && <p role="status" className="text-sm font-semibold">{answers(current.newDate ? "newDate" : "timeChanged")}</p>}
            {current.confirmed && <p role="status" className="text-sm font-semibold">{answers("coming")}</p>}
            {assigned && assigned.status === "upcoming" && !current.confirmed && <Button type="button" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => void confirm(assigned)}>{answers("beThere")}</Button>}
            <ServiceOrder ministryId={current.ministryId} serviceId={current.serviceId} onAnswered={() => { setPicked(null); router.refresh(); }} />
          </>}
          {assigned && assigned.leads && !assigned.cancelledAt && assigned.status === "upcoming" && <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => void remind(assigned)}>{roster("shift.remind")}</Button>}
          {assigned && !assigned.cancelledAt && assigned.status === "upcoming" && !assigned.pending && <ConfirmDialog trigger={<Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold">{t("cantServe")}</Button>}
            title={t("cantServeTitle")} description={t("cantServeDescription")} confirmLabel={t("cantServeConfirm")} cancelLabel={t("cancel")} onConfirm={() => change(assigned)} />}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
