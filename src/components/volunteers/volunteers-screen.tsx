/** Harvest-owned composition, no kit code of its own: after the approved drawings: the title with one button, the shared segmented tabs as the joined switch, and the shell header on a phone. Each view names its own kit item. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { ChevronLeft, ChevronRight, Ellipsis, Plus, Search, X } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { theirSave } from "@/lib/their-save";
import { addDays, conflictKey, dayDate, slotsByDay, type Roster, type RosterNames, type RosterRange, type RosterSlot, type RosterTab, type RosterWarning } from "@/lib/volunteer-roster-ui";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SegmentedTabsList, SegmentedTabsTrigger } from "@/components/ui/segmented-tabs";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { RotaView } from "./rota";
import { TeamsView } from "./teams";
import { RequestsView } from "./requests";
import { readAgainIfReachable } from "@/hooks/use-once";
import { AvailabilityView } from "./availability";
import { ShiftDialog } from "./shift-dialog";
import { RoleDialog } from "./role-dialog";

export type RosterAct = (body: Record<string, unknown>, /** What the success message says instead of "Saved". */ done?: string, /** A form whose save somebody else beat: given what they stored. */ onClash?: (theirs: unknown) => void, /** A new shift's one-time key (hooks/use-once). */ key?: string) => Promise<boolean>;
export type RosterContext = { roster: Roster; names: RosterNames; me: string; manage: boolean; people: boolean; projects: boolean; timeZone: string; today: string; tenantId: string; servingUrl: string; act: RosterAct };

/**
 * Ministry > Volunteers: the rota (a list by day, or a week grid from 1024px), teams, requests (staff) and availability, as page pills. Every change goes
 * to the roster API and the page reloads its data; the API decides who may do what, the screen only hides what a viewer cannot use.
 */
export function VolunteersScreen({ tenantId, tab, tabs, day, today, range, roster, names, me, manage, people, projects, timeZone, servingUrl }: {
  tenantId: string; tab: RosterTab; tabs: RosterTab[]; day: string; today: string; range: RosterRange; roster: Roster; names: RosterNames; me: string;
  manage: boolean; people: boolean; projects: boolean; timeZone: string; servingUrl: string;
}) {
  const t = useTranslations("Volunteers"), format = useFormatter(), request = useRequest(), router = useRouter();
  const base = `/workspaces/${tenantId}/volunteers`, api = `/api/workspaces/${tenantId}/volunteers`;
  const [typed, setQuery] = useRemembered<string>("search", "");
  const query = typed;
  const [creating, setCreating] = useState<"shift" | "role" | null>(null), [editing, setEditing] = useState<RosterSlot | null>(null), [copying, setCopying] = useState<RosterSlot | null>(null);

  const errors = useTranslations("SaveAnswer");
  const act: RosterAct = async (body, done, onClash, key) => {
    const result = await request<{ warnings?: RosterWarning[]; sent?: boolean; already?: boolean }>(api, { method: "POST", body, ...(key ? { headers: { "Idempotency-Key": key } } : {}) });
    // Without an answer the schedule is read again, if it can be reached: the shift may be on it.
    if (!result.ok && key && (result.status === 0 || result.status >= 500)) { notify.error(errors("maybeSavedSafe")); void readAgainIfReachable(() => router.refresh()); return false; }
    // Somebody saved first: the form that sent this says so and offers both.
    const theirs = result.ok ? null : theirSave<unknown>(result);
    if (theirs && onClash) { onClash(theirs); router.refresh(); return false; }
    if (!result.ok) { notify.error(result.status === 409 ? t(`errors.${conflictKey(result.details?.code)}`) : result.error); return false; }
    const warning = result.data.warnings?.[0];
    // A reminder goes once per shift and person: said plainly when nobody was left to tell.
    if (result.data.sent === false) notify.info(t(result.data.already ? "shift.reminderAlready" : "shift.reminderNobody"));
    else if (warning) notify.info(t("warned", { warning: t(`warnings.${warning}`) })); else notify.success(done ?? t("saved"));
    router.refresh();
    return true;
  };
  const context: RosterContext = { roster, names, me, manage, people, projects, timeZone, today, tenantId, servingUrl, act };

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? roster.slots.filter((slot) => slot.title.toLowerCase().includes(needle) || (roster.roles.find((role) => role.id === slot.roleId)?.name ?? "").toLowerCase().includes(needle)) : roster.slots;
  }, [roster, query]);
  const href = (next: { tab?: RosterTab; day?: string }) => {
    const params = new URLSearchParams({ tab: next.tab ?? tab }), target = next.day ?? day;
    if (target !== today) params.set("day", target);
    return `${base}?${params}`;
  };
  const activeRoles = roster.roles.filter((role) => !role.archived);
  const add = tab === "teams" ? "role" : "shift";
  const canAdd = manage && (tab === "rota" || tab === "teams");
  const searchable = tab === "rota" || tab === "teams", searchLabel = tab === "teams" ? t("teams.search") : t("search");
  const addLabel = add === "role" ? t("newRole") : t("newShift");

  // The week (Rota, Teams) or month (Availability) the page shows, with previous and next.
  const step = tab === "availability" ? "month" : "week";
  const move = (direction: -1 | 1) => step === "week" ? addDays(range.from, 7 * direction) : addDays(direction === 1 ? range.to : range.from, direction);
  const period = step === "week"
    // Not dateTimeRange: Node and the browser format ranges with different spaces, which breaks hydration.
    ? t("week.range", { from: format.dateTime(printableDay(dayDate(range.from)), { timeZone: "UTC", day: "numeric", month: "short" }), to: format.dateTime(printableDay(dayDate(range.to)), { timeZone: "UTC", day: "numeric", month: "short" }) })
    : format.dateTime(printableDay(dayDate(range.from)), { timeZone: "UTC", month: "long", year: "numeric" });
  // A compact row: round arrows (44px on a phone) and This week as a filter chip (product-list5 ChipRow style).
  const stepper = (tab === "rota" || tab === "availability") && <div className="flex items-center gap-1" data-volunteers-period="">
    <Button asChild variant="ghost" size="icon" className="rounded-full max-lg:size-11"><Link href={href({ day: move(-1) })} prefetch={false} aria-label={step === "week" ? t("week.previous") : t("availability.previousMonth")}><ChevronLeft aria-hidden="true" /></Link></Button>
    <span className="min-w-0 text-sm font-medium tabular-nums" aria-live="polite">{period}</span>
    <Button asChild variant="ghost" size="icon" className="rounded-full max-lg:size-11"><Link href={href({ day: move(1) })} prefetch={false} aria-label={step === "week" ? t("week.next") : t("availability.nextMonth")}><ChevronRight aria-hidden="true" /></Link></Button>
    {(today < range.from || today > range.to) && <Button asChild variant="outline" size="responsive" data-chip="" className="ms-1 shrink-0 rounded-full"><Link href={href({ day: today })} prefetch={false}>{t("week.current")}</Link></Button>}
  </div>;

  return <div className="min-w-0 space-y-4">
    {/* On a phone the bar above carries back, the title and this menu; from 1024px the title stands here with the one main button. */}
    <div className="flex items-center justify-between gap-3 max-lg:sr-only">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      {canAdd && <Button className="rounded-full max-lg:hidden" onClick={() => setCreating(add)} data-volunteers-add=""><Plus aria-hidden="true" />{addLabel}</Button>}
    </div>
    {canAdd && <ShellHeaderPortal><div className="ms-auto flex shrink-0 lg:hidden"><DropdownMenu>
      <DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52" sheetTitle={t("title")}>
        <DropdownMenuItem className="min-h-11" onSelect={() => setCreating(add)} data-list-add=""><Plus aria-hidden="true" />{addLabel}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu></div></ShellHeaderPortal>}

    <Tabs value={tab} onValueChange={(value) => router.push(href({ tab: value as RosterTab, day }))} className="gap-4">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 max-lg:w-full" data-volunteers-tabs="">
        <SegmentedTabsList aria-label={t("tabsLabel")} className="w-full rounded-full! bg-foreground/[0.06] p-1 group-data-[orientation=horizontal]/tabs:h-auto max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:h-auto max-lg:group-data-[orientation=horizontal]/tabs:bg-clip-border max-lg:group-data-[orientation=horizontal]/tabs:p-1 lg:w-fit">
          {tabs.map((value) => <SegmentedTabsTrigger key={value} value={value} className="flex-1 group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:py-0 lg:group-data-[orientation=horizontal]/tabs:h-9 [&_[data-slot=tabs-trigger-pill]]:rounded-full! [&_[data-slot=tabs-trigger-pill]]:px-1 [&_[data-slot=tabs-trigger-pill]]:after:hidden data-[state=active]:[&_[data-slot=tabs-trigger-pill]]:bg-card lg:[&_[data-slot=tabs-trigger-pill]]:px-6">
            {value === "requests" && roster.pending ? t("tabs.requestsCount", { count: roster.pending }) : t(`tabs.${value}`)}</SegmentedTabsTrigger>)}
        </SegmentedTabsList>
      </div>
      {stepper}
      {searchable && <InputGroup className="w-full max-lg:h-11 max-lg:rounded-[13px] max-lg:bg-card max-lg:shadow-search lg:w-56"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" value={typed} onChange={(event) => setQuery(event.target.value)} aria-label={searchLabel} placeholder={searchLabel} className="max-lg:h-11" />
        {typed && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="max-lg:size-11" aria-label={t("clearSearch")} onClick={() => setQuery("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}</InputGroup>}
    </div>

    <TabsContent value={tab} tabIndex={-1} className="flex-none">
    {tab === "rota" && <RotaView context={context} days={slotsByDay(shown)} filtered={Boolean(query.trim())} onClearSearch={() => setQuery("")}
      onCreate={manage ? () => setCreating("shift") : undefined} onEdit={setEditing} onDuplicate={setCopying} />}
    {tab === "teams" && <TeamsView context={context} query={query} onClearSearch={() => setQuery("")} onCreate={manage ? () => setCreating("role") : undefined} />}
    {tab === "requests" && manage && <RequestsView context={context} />}
    {tab === "availability" && <AvailabilityView context={context} month={range.from} />}
    </TabsContent>
    </Tabs>

    {manage && <ShiftDialog key={editing?.id ?? (copying ? `copy-${copying.id}` : "new")} open={creating === "shift" || editing !== null || copying !== null} onOpenChange={(open) => { if (!open) { setCreating(null); setEditing(null); setCopying(null); } }}
      slot={editing} copy={copying} roles={activeRoles} day={day >= range.from && day <= range.to ? day : range.from} timeZone={timeZone} act={act} />}
    {manage && <RoleDialog open={creating === "role"} onOpenChange={(open) => { if (!open) setCreating(null); }} role={null} context={context} />}
  </div>;
}
