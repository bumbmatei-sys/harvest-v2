/** Harvest-owned composition, no kit code of its own: the CRM list header, the shared PillRow (scroll-shadow11) for the views and PhoneListHead on a phone. Each view names its own kit item. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { ArrowLeftRight, CalendarDays, CalendarX2, ChevronLeft, ChevronRight, Plus, Search, UsersRound } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { addDays, conflictKey, dayDate, slotsByDay, type Roster, type RosterNames, type RosterRange, type RosterSlot, type RosterTab, type RosterWarning } from "@/lib/volunteer-roster-ui";
import { PillRow } from "@/components/phone-nav/page-pills";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { RotaView } from "./rota";
import { TeamsView } from "./teams";
import { RequestsView } from "./requests";
import { AvailabilityView } from "./availability";
import { ShiftDialog } from "./shift-dialog";
import { RoleDialog } from "./role-dialog";

const tabIcon = { rota: CalendarDays, teams: UsersRound, requests: ArrowLeftRight, availability: CalendarX2 } as const;
export type RosterAct = (body: Record<string, unknown>, /** What the success message says instead of "Saved". */ done?: string) => Promise<boolean>;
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
  const [query, setQuery] = useRemembered<string>("search", ""), [view, setView] = useRemembered<"list" | "week">("view", "list", ["list", "week"]);
  const [creating, setCreating] = useState<"shift" | "role" | null>(null), [editing, setEditing] = useState<RosterSlot | null>(null), [copying, setCopying] = useState<RosterSlot | null>(null);

  const act: RosterAct = async (body, done) => {
    const result = await request<{ warnings?: RosterWarning[]; sent?: boolean; already?: boolean }>(api, { method: "POST", body });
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
  const pills = tabs.map((value) => ({ id: value, href: href({ tab: value, day }), label: t(`tabs.${value}`), icon: tabIcon[value], active: value === tab }));
  const activeRoles = roster.roles.filter((role) => !role.archived);
  const add = tab === "teams" ? "role" : "shift";
  const canAdd = manage && (tab === "rota" || tab === "teams");
  const searchable = tab === "rota" || tab === "teams", searchLabel = tab === "teams" ? t("teams.search") : t("search");
  const addLabel = add === "role" ? t("newRole") : t("newShift");
  const count = tab === "rota" ? t("phoneCount", { count: shown.length }) : null;

  // The week (Rota, Teams) or month (Availability) the page shows, with previous and next.
  const step = tab === "availability" ? "month" : "week";
  const move = (direction: -1 | 1) => step === "week" ? addDays(range.from, 7 * direction) : addDays(direction === 1 ? range.to : range.from, direction);
  const period = step === "week"
    // Not dateTimeRange: Node and the browser format ranges with different spaces, which breaks hydration.
    ? t("week.range", { from: format.dateTime(printableDay(dayDate(range.from)), { day: "numeric", month: "short" }), to: format.dateTime(printableDay(dayDate(range.to)), { day: "numeric", month: "short" }) })
    : format.dateTime(printableDay(dayDate(range.from)), { month: "long", year: "numeric" });
  // A compact row: round arrows (44px on a phone) and This week as a filter chip (product-list5 ChipRow style).
  const stepper = (tab === "rota" || tab === "availability") && <div className="flex items-center gap-1" data-volunteers-period="">
    <Button asChild variant="ghost" size="icon" className="rounded-full max-lg:size-11"><Link href={href({ day: move(-1) })} prefetch={false} aria-label={step === "week" ? t("week.previous") : t("availability.previousMonth")}><ChevronLeft aria-hidden="true" /></Link></Button>
    <span className="min-w-0 text-sm font-medium tabular-nums" aria-live="polite">{period}</span>
    <Button asChild variant="ghost" size="icon" className="rounded-full max-lg:size-11"><Link href={href({ day: move(1) })} prefetch={false} aria-label={step === "week" ? t("week.next") : t("availability.nextMonth")}><ChevronRight aria-hidden="true" /></Link></Button>
    {(today < range.from || today > range.to) && <Button asChild variant="outline" size="responsive" data-chip="" className="ms-1 shrink-0 rounded-full"><Link href={href({ day: today })} prefetch={false}>{t("week.current")}</Link></Button>}
  </div>;

  return <PhoneListHead className="min-w-0 space-y-4">
    {/* Header: the CRM list header (eyebrow, title with count, actions); on a phone the count line and the round add button. */}
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-lg:flex-nowrap lg:items-end">
      <div {...phoneListFlat} className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{t("title")}{tab === "rota" && shown.length > 0 && <Badge variant="secondary" className="rounded-md tabular-nums">{format.number(shown.length, "integer")}</Badge>}</h1>
        {/* As on the other phone lists, the unified menu reads the count out but does not draw it. */}
        {count && <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden"><span className="[[data-unified-phone]_&]:sr-only">{count}</span></p>}</div>
      {canAdd && <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2">
        <Button className="max-lg:hidden" onClick={() => setCreating(add)} data-volunteers-add=""><Plus aria-hidden="true" />{addLabel}</Button>
        <PhoneMoreSheet title={t("title")} />
        <PhoneRoundButton label={addLabel} className="lg:hidden" data-list-add onClick={() => setCreating(add)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>}
    </div>

    {/* Phone: search (Rota) and the view pills, placed by PhoneListHead; desktop shows the pills under the header. */}
    {searchable && <div {...phoneListSlot("lead")} className="hidden phone-list:block">
      <InputGroup className="phone-list:h-auto"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={searchLabel} placeholder={searchLabel} className="h-11" /></InputGroup></div>}
    <div {...phoneListSlot("chips")} className="min-w-0 [[data-unified-phone]_&]:max-lg:hidden" data-volunteers-tabs=""><PillRow id="volunteers" label={t("tabsLabel")} items={pills} className="w-fit max-w-full" /></div>

    {/* Unified phone: the header band reaches 12px below the search, so what follows starts 16px below the band. */}
    <div className={`flex flex-wrap items-center justify-between gap-2 [[data-unified-phone]_&]:max-lg:pt-7 ${stepper ? "[[data-unified-phone]_&]:max-lg:pb-4" : ""}`}>
      {stepper}
      {searchable && <div className="flex flex-wrap items-center gap-2 phone-list:hidden">
        <InputGroup className="w-56"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={searchLabel} placeholder={searchLabel} /></InputGroup>
        {tab === "rota" && <ToggleGroup type="single" variant="outline" size="sm" value={view} onValueChange={(value) => value && setView(value as "list" | "week")} aria-label={t("viewLabel")} className="max-lg:hidden">
          <ToggleGroupItem value="list">{t("views.list")}</ToggleGroupItem><ToggleGroupItem value="week">{t("views.week")}</ToggleGroupItem>
        </ToggleGroup>}
      </div>}
    </div>

    {tab === "rota" && <RotaView context={context} days={slotsByDay(shown)} view={view} from={range.from} filtered={Boolean(query.trim())} onClearSearch={() => setQuery("")}
      onCreate={manage ? () => setCreating("shift") : undefined} onEdit={setEditing} onDuplicate={setCopying} />}
    {tab === "teams" && <TeamsView context={context} query={query} onClearSearch={() => setQuery("")} onCreate={manage ? () => setCreating("role") : undefined} />}
    {tab === "requests" && manage && <RequestsView context={context} />}
    {tab === "availability" && <AvailabilityView context={context} month={range.from} />}

    {manage && <ShiftDialog key={editing?.id ?? (copying ? `copy-${copying.id}` : "new")} open={creating === "shift" || editing !== null || copying !== null} onOpenChange={(open) => { if (!open) { setCreating(null); setEditing(null); setCopying(null); } }}
      slot={editing} copy={copying} roles={activeRoles} day={day >= range.from && day <= range.to ? day : range.from} timeZone={timeZone} act={act} />}
    {manage && <RoleDialog open={creating === "role"} onOpenChange={(open) => { if (!open) setCreating(null); }} role={null} context={context} />}
  </PhoneListHead>;
}
