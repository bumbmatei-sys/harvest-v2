/** Reuse only: the shared SettingsList rows, AppTile and Button. Founder-approved drawings, docs/design/reference/close-ministry (25 Dec 2026). Notes: docs/ui-sources/close-ministry.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, BookOpen, CalendarDays, CircleSlash, Clock3, FileText, Globe, Link2, Mail, Trash2, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { SettingsList, type SettingsListRow } from "@/components/settings/settings-list";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PhoneTone } from "@/lib/phone-apps";
import { CLOSING_DAYS } from "@/lib/closing-days";
import { ClosingSheet, fetchFresh, useDay } from "./shared";

type Line = [id: string, icon: LucideIcon, tone: PhoneTone, label: string, detail: string];
const rows = (lines: Line[]): SettingsListRow[] => lines.map(([id, icon, tone, label, detail]) => ({ id, kind: "value", icon, leading: <AppTile app={{ icon, tone }} />, label, detail }));
// The day everything stops is the deep red of the closing button, in both themes.
const todayDot = "bg-danger-fill text-danger-fill-foreground";
const dots = { today: todayDot, undo: "bg-[var(--hv-tile-orange)]", erased: "bg-[var(--hv-tile-slate)]" };

/** One step of the timeline: a coloured dot, what and when, and its cards. */
function Step({ id, icon: Icon, title, when, children }: { id: keyof typeof dots; icon: LucideIcon; title: string; when: string; children: React.ReactNode }) {
  return <section className="relative ps-8" data-closing-step={id}>
    <span aria-hidden="true" className="absolute top-7 bottom-0 left-[9px] border-s rtl:right-[9px] rtl:left-auto" />
    <span aria-hidden="true" className={cn("absolute top-0.5 left-0 grid size-5 place-items-center rounded-full text-[var(--hv-tile-fg)] rtl:right-0 rtl:left-auto", dots[id])}><Icon className="size-3" /></span>
    <div className="mb-2 flex items-baseline justify-between gap-3"><h3 className="text-[15px] font-semibold">{title}</h3><span className="shrink-0 text-xs text-muted-foreground">{when}</span></div>
    {children}
  </section>;
}

/** "Close this ministry", step one: what stops today, what stays for 30 days (and what will not come back), and what is kept by law. */
export function CloseMinistryScreen({ tenantId, name, timeZone, onCancel }: { tenantId: string; name: string; timeZone: string; onCancel: () => void }) {
  const t = useTranslations("MinistryClosing"), day = useDay(timeZone);
  const [now] = useState(() => new Date()), [sheet, setSheet] = useState<{ fresh: boolean } | null>(null), [asking, setAsking] = useState(false);
  const erased = day(now.getTime() + CLOSING_DAYS * 86_400_000);
  async function next() { setAsking(true); const fresh = await fetchFresh(tenantId); setAsking(false); setSheet({ fresh }); }
  return <div data-settings-screen="data/close" className="flex flex-col gap-1">
    {/* One column on a phone, in the order of the days; two on a computer, with what does not come back under the left one. */}
    <div className="flex flex-col md:grid md:grid-cols-2 md:items-start md:gap-x-6">
      <div className="contents md:flex md:flex-col">
        <div className="order-1"><Step id="today" icon={CircleSlash} title={t("stops")} when={day(now)}>
          <SettingsList groups={[{ id: "today", rows: rows([
            ["public", Globe, "blue", t("publicPages"), t("publicPagesDetail")], ["sends", Mail, "orange", t("sends"), t("sendsDetail")],
            ["events", CalendarDays, "teal", t("events"), t("eventsDetail")], ["accounts", Link2, "violet", t("accounts"), t("accountsDetail")],
          ]) }]} />
        </Step></div>
        <div className="order-3 ps-8">
          <SettingsList groups={[{ id: "lost", label: t("lost"), rows: rows([
            ["lost-accounts", Link2, "violet", t("lostAccounts"), t("lostAccountsDetail")], ["lost-social", Link2, "violet", t("lostSocial"), t("lostSocialDetail")],
            ["lost-sends", Mail, "orange", t("lostSends"), t("lostSendsDetail")], ["lost-articles", FileText, "slate", t("lostArticles"), t("lostArticlesDetail")],
            ["lost-events", CalendarDays, "teal", t("lostEvents"), t("lostEventsDetail")],
          ]) }]} />
        </div>
      </div>
      <div className="contents md:flex md:flex-col">
        <div className="order-2"><Step id="undo" icon={Clock3} title={t("undo")} when={t("undoDays", { days: CLOSING_DAYS })}>
          <SettingsList groups={[{ id: "stays", rows: rows([["courses", BookOpen, "teal", t("courses"), t("coursesDetail")]]) }]} />
        </Step></div>
        <div className="order-4"><Step id="erased" icon={Trash2} title={t("erased")} when={erased}>
          <SettingsList groups={[{ id: "kept", rows: rows([["gifts", FileText, "slate", t("gifts"), t("giftsDetail")], ["refused", Ban, "slate", t("refused"), t("refusedDetail")]]) }]} />
        </Step></div>
      </div>
    </div>
    <p className="px-4 text-center text-xs text-muted-foreground">{t("note")}</p>
    <div className="sticky -bottom-4 z-10 -mb-4 flex justify-end gap-2 bg-[var(--st-bg)] pt-3 pb-4 md:-bottom-6 md:-mb-6 md:pb-6">
      <Button type="button" variant="secondary" className="hidden min-h-11 rounded-full px-5 md:inline-flex" onClick={onCancel}>{t("cancel")}</Button>
      <Button type="button" className="min-h-[52px] w-full rounded-full bg-foreground text-[15px] font-semibold text-background hover:bg-foreground/90 md:min-h-11 md:w-auto md:px-5" disabled={asking} onClick={() => void next()}>{t("continue")}</Button>
    </div>
    {sheet && <ClosingSheet mode="close" open onOpenChange={(open) => { if (!open) setSheet(null); }} fresh={sheet.fresh} tenantId={tenantId} name={name} erasedOn={erased}
      returnTo={`/workspaces/${tenantId}/crm/people?settings=data/close`} onDone={() => window.location.replace(`/workspaces/${tenantId}/home`)} />}
  </div>;
}
