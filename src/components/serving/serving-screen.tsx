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
import type { listPersonalServing } from "@/server/personal-serving";

type Shift = Omit<Awaited<ReturnType<typeof listPersonalServing>>[number], "startsAt" | "endsAt"> & { startsAt: string; endsAt: string };

/**
 * Serving (missing-screens reference, Personal → Serving): the person's own shifts from their ministries' volunteer rosters, with All and Weekend chips, a search
 * and a detail sheet. The reference's public opportunities, Interested and bookmark controls have no feature behind them and are left out. Times are shown in the
 * ministry's time zone.
 */
export function ServingScreen({ shifts, intro }: { shifts: Shift[]; /** What waits for an answer, above the list (an invitation to serve). */ intro?: React.ReactNode }) {
  const t = useTranslations("MyServing"), shell = useTranslations("ComponentsAppShell"), format = useFormatter();
  const [folded, setFolded] = useState({ coming: false, past: false });
  const [filter, setFilter] = useState<"all" | "weekend">("all"), [text, setText] = useState(""), [openId, setOpenId] = useState<string | null>(null);
  const day = (shift: Shift) => format.dateTime(new Date(shift.startsAt), { weekday: "short", day: "numeric", month: "short", timeZone: shift.timeZone });
  const time = (iso: string, timeZone: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone });
  const weekend = (shift: Shift) => /^S/.test(new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: shift.timeZone }).format(new Date(shift.startsAt)));
  const wanted = text.trim().toLocaleLowerCase();
  const shown = shifts.filter((shift) => (filter === "all" || weekend(shift))
    && (!wanted || [shift.roleName, shift.title, shift.ministryName].some((value) => value.toLocaleLowerCase().includes(wanted))));
  const coming = shown.filter((shift) => shift.status !== "recent"), past = shown.filter((shift) => shift.status === "recent").reverse();
  const current = shifts.find((shift) => shift.id === openId) ?? null;
  const tile = phoneAppPresentation("serving");
  // The Home's foldable group (chevron and divider); an empty list says why inside it, so search, chips and heading stay on screen.
  const list = (id: "coming" | "past", title: string, rows: Shift[]) => <HomeGroup id={`serving-${id}`} title={title} open={!folded[id]} onOpenChange={(open) => setFolded((now) => ({ ...now, [id]: !open }))}>
    {rows.length === 0 ? <EmptyState icon={HandHeart} title={t(shifts.length === 0 ? "empty" : "emptyFiltered")} description={shifts.length === 0 ? t("emptyDescription") : undefined} /> : <ul aria-label={title} className="flex flex-col divide-y divide-[var(--hv-line)]">{rows.map((shift) => <ChatListRow key={shift.id} active={null} onSelect={() => setOpenId(shift.id)}
      className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium" buttonProps={{ "data-testid": "serving-row", "data-status": shift.status }}
      avatar={<AppTile app={tile} />} name={shift.roleName}
      preview={<span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{t("meta", { ministry: shift.ministryName, day: day(shift), time: time(shift.startsAt, shift.timeZone) })}</span>}
      trailing={<span className="flex items-center gap-1.5">{shift.status === "ongoing" && <Badge variant="secondary" className="h-5 rounded-full px-2 text-xs">{t("now")}</Badge>}<ChevronRight className="text-muted-foreground size-4" aria-hidden="true" /></span>} />)}</ul>}
  </HomeGroup>;
  const chips = (["all", "weekend"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: filter === id, onSelect: () => setFilter(id) }));
  return <div className="space-y-4" data-serving-root="">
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
    {intro}
    {/* A shift shown above (a ministry the person serves without belonging to it) is not followed by "No shifts yet". */}
    <div className={shifts.length === 0 ? "[[data-serving-root]:has([data-serving-shift])_&]:hidden" : undefined}>
      {(coming.length > 0 || past.length === 0) && list("coming", t("yourShifts"), coming)}
      {past.length > 0 && list("past", t("pastShifts"), past)}
    </div>

    <PhoneSheet open={!!current} onOpenChange={(open) => { if (!open) setOpenId(null); }}>
      {current && <PhoneSheetContent title={t("detailsTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-serving-detail>
        <div className="flex flex-col gap-3 pb-2">
          <div className="rounded-[15px] border border-[var(--hv-line)] bg-card p-4" data-serving-panel>
            <h2 className="text-[17px] font-semibold break-words">{current.roleName}</h2>
            <p className="text-muted-foreground mt-2 text-xs break-words">{t("meta", { ministry: current.ministryName, day: day(current), time: t("timeRange", { start: time(current.startsAt, current.timeZone), end: time(current.endsAt, current.timeZone) }) })}</p>
            {current.title && current.title !== current.roleName && <p className="text-muted-foreground mt-3 text-[13px] leading-relaxed break-words">{current.title}</p>}
          </div>
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
