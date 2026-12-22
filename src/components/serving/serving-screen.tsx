"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, HandHeart, Search, X } from "lucide-react";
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
import { conflictKey, type RosterWarning } from "@/lib/volunteer-roster-ui";
import { notify } from "@/lib/toast";
import type { listOpenShifts, listPersonalServing } from "@/server/personal-serving";

type Times = { startsAt: string; endsAt: string };
type Shift = Omit<Awaited<ReturnType<typeof listPersonalServing>>[number], keyof Times> & Times;
type OpenShift = Omit<Awaited<ReturnType<typeof listOpenShifts>>[number], keyof Times> & Times;

/**
 * Serving (missing-screens reference, Personal → Serving): the person's own shifts from their ministries' volunteer rosters and the open shifts they can sign up to,
 * with All and Weekend chips, a search and a detail sheet (sign up, or ask not to serve, which the ministry answers). The reference's public opportunities, Interested and bookmark controls have no feature behind them and are left out. Times are shown in the
 * ministry's time zone.
 */
export function ServingScreen({ shifts, open, show }: { shifts: Shift[]; open: OpenShift[]; /** An open shift to show at once (a link from Discover). */ show?: string }) {
  const router = useRouter(), request = useRequest(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const roster = useTranslations("Volunteers");
  // The open shift the sheet shows stays on screen (with its message) even when a refresh takes it off the list.
  const [picked, setPicked] = useState<Shift | OpenShift | null>(null);
  const t = useTranslations("MyServing"), shell = useTranslations("ComponentsAppShell"), format = useFormatter();
  const [folded, setFolded] = useState({ coming: false, past: false, open: false });
  const [filter, setFilter] = useState<"all" | "weekend">("all"), [text, setText] = useState(""), [openId, setOpenId] = useState<string | null>(show ?? null);
  const day = (shift: Shift | OpenShift) => format.dateTime(new Date(shift.startsAt), { weekday: "short", day: "numeric", month: "short", timeZone: shift.timeZone });
  const time = (iso: string, timeZone: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone });
  const weekend = (shift: Shift | OpenShift) => /^S/.test(new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: shift.timeZone }).format(new Date(shift.startsAt)));
  const wanted = text.trim().toLocaleLowerCase();
  const matches = (shift: Shift | OpenShift) => (filter === "all" || weekend(shift))
    && (!wanted || [shift.roleName, shift.title, shift.ministryName].some((value) => value.toLocaleLowerCase().includes(wanted)));
  const shown = shifts.filter(matches), shownOpen = open.filter(matches);
  const coming = shown.filter((shift) => shift.status !== "recent"), past = shown.filter((shift) => shift.status === "recent").reverse();
  const assigned = shifts.find((shift) => shift.id === openId) ?? null;
  const offered = open.find((shift) => shift.slotId === openId) ?? null;
  const current = assigned ?? offered ?? (openId ? picked : null);
  // A shift on now says only its times: the date is today, and the row has its Now badge.
  const when = (shift: Shift | OpenShift) => "status" in shift && shift.status === "ongoing"
    ? t("onNow", { ministry: shift.ministryName, time: t("timeRange", { start: time(shift.startsAt, shift.timeZone), end: time(shift.endsAt, shift.timeZone) }) })
    : t("meta", { ministry: shift.ministryName, day: day(shift), time: time(shift.startsAt, shift.timeZone) });
  async function change(action: "signup" | "decline", shift: Shift | OpenShift) {
    setBusy(true); setError("");
    const result = await request<{ warnings?: RosterWarning[] }>(`/api/workspaces/${shift.ministryId}/volunteers`, { method: "POST", body: { action, slotId: shift.slotId } });
    setBusy(false);
    if (!result.ok) {
      const failed = result.status === 409 ? roster(`errors.${conflictKey(result.details?.code)}`) : result.error;
      setError(failed); router.refresh(); return failed;
    }
    const warning = result.data.warnings?.[0];
    if (warning) notify.info(roster("warned", { warning: roster(`warnings.${warning}`) })); else notify.success(action === "signup" ? t("signedUp") : t("requestSent"));
    setOpenId(null); router.refresh();
  }
  const tile = phoneAppPresentation("serving");
  // The Home's foldable group (chevron and divider); an empty list says why inside it, so search, chips and heading stay on screen.
  const list = (id: "coming" | "past" | "open", title: string, rows: (Shift | OpenShift)[]) => <HomeGroup id={`serving-${id}`} title={title} open={!folded[id]} onOpenChange={(open) => setFolded((now) => ({ ...now, [id]: !open }))}>
    {rows.length === 0 ? <EmptyState icon={HandHeart} title={t(shifts.length === 0 ? "empty" : "emptyFiltered")} description={shifts.length === 0 ? t("emptyDescription") : undefined} /> : <ul aria-label={title} className="flex flex-col divide-y divide-[var(--hv-line)]">{rows.map((shift) => { const key = "id" in shift ? shift.id : shift.slotId, status = "status" in shift ? shift.status : "open"; return <ChatListRow key={key} active={null} onSelect={() => { setError(""); setPicked(shift); setOpenId(key); }}
      className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium" buttonProps={{ "data-testid": "serving-row", "data-status": status }}
      avatar={<AppTile app={tile} />} name={shift.roleName}
      preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{when(shift)}</span>}
      trailing={<span className="flex items-center gap-1.5">{status === "ongoing" && <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{t("now")}</Badge>}<ChevronRight className="text-muted-foreground size-4" aria-hidden="true" /></span>} />; })}</ul>}
  </HomeGroup>;
  const chips = (["all", "weekend"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  return <div className="space-y-4">
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("title")}</h1>
        <div role="search" {...phoneListSlot("lead")}>
          <InputGroup className="h-11 rounded-[12px]">
            <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={text} maxLength={120} onChange={(event) => setText(event.target.value)} className="h-11 [&::-webkit-search-cancel-button]:hidden" />
            {text && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11" aria-label={t("clearSearch")} onClick={() => setText("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
          </InputGroup>
        </div>
        <div {...phoneListSlot("chips")}><ChipRow label={t("chipsLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    <div>
      {(coming.length > 0 || past.length === 0) && list("coming", t("yourShifts"), coming)}
      {shownOpen.length > 0 && list("open", t("openShifts"), shownOpen)}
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
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {!assigned && offered && <Button type="button" disabled={busy} className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90" onClick={() => void change("signup", current)}>{t("signUp")}</Button>}
          {assigned?.pending && <p role="status" className="text-muted-foreground text-sm">{assigned.pending === "swap" ? t("swapPending") : t("declinePending")}</p>}
          {assigned && assigned.status === "upcoming" && !assigned.pending && <ConfirmDialog trigger={<Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold">{t("cantServe")}</Button>}
            title={t("cantServeTitle")} description={t("cantServeDescription")} confirmLabel={t("cantServeConfirm")} cancelLabel={t("cancel")} onConfirm={() => change("decline", assigned)} />}
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
