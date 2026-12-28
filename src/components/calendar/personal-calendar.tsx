"use client";
import { QuickField, quickFormClass } from "@/components/quick-create/quick-form";
import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, dayOf, withoutNewItem, forgetOpenItem, isDay, reminderSavedEvent, stillAsked, localDay, localTime, sortItems, weekOf, windowAround, withinWindow, type CalendarItem } from "@/lib/personal-calendar";
import { request } from "@/hooks/use-request";
import { useIsMobile } from "@/hooks/use-mobile";
import type { PersonalCalendar as Loaded } from "@/server/personal-calendar";
import { ChipRow } from "@/components/discover/discover-chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DatePicker } from "@/components/date-field";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ResponsivePanel } from "@/components/responsive-panel";
import { PinButton } from "@/components/personal/pin-button";
import { useCalendarSettings } from "@/components/personal/application-settings";
import { SheetPanel, ToolGroup, ToolRow, ToolRows, ToolScreen, sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";

type View = "day" | "week";

/**
 * Calendar (navigation reference, Personal → Calendar): the month and year with previous, Today and next, a week strip with a dot on days that have something, Day and
 * Week, and that day's (or week's) items: the events the person is going to and their private reminders. A reminder opens a sheet to mark it done or delete it; the plus
 * adds one. Events read through each joined community's member event list; reminders are the person's own (`/api/account/reminders`, row-level security by user).
 */
export function PersonalCalendar({ openReminder, startDay, clocks = "en-US", sync = false }: { /** Calendar sync exists here (events are on). */ sync?: boolean; /** A reminder to show at once, on `startDay` (a link from Home, Saved or Activity). */ openReminder?: string; startDay?: string; /** The person's clock convention (`clockLocale`). */ clocks?: string } = {}) {
  const quick = useTranslations("QuickCreate"), t = useTranslations("MyCalendar"), locale = useLocale(), settings = useCalendarSettings(sync);
  const [today, setToday] = useState<string | null>(null), [day, setDay] = useState<string | null>(startDay && isDay(startDay) ? startDay : null), [view, setView] = useState<View>("day");
  const [loaded, setLoaded] = useState<{ range: { from: string; to: string }; data: Loaded; stale: boolean } | "error" | null>(null);
  const [query, setQuery] = useState("");
  const Month = useIsMobile() ? "h1" : "h2";
  const [openKey, setOpenKey] = useState<string | null>(openReminder ? `reminder:${openReminder}` : null);
  // The reminder being edited, as it was when Edit was tapped: the form and the save use only this, so a failed read or a newer version never turns it into a new one.
  const [editing, setEditing] = useState<{ id: string; version: number; title: string; day: string; time: string | null } | null>(null), [adding, setAdding] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (openKey === null) forgetOpenItem(); }, [openKey]);
  // The + sheet's "Personal event" opens the new-event form here.
  // `?new=1` (the + menu's "Personal event") opens the form and is cleared through the router, so asking again opens it again.
  const router = useRouter(), asked = useSearchParams().get("new") === "1";
  useEffect(() => { const open = () => { if (!asked) return; setAdding(true); router.replace(withoutNewItem(window.location.href), { scroll: false }); }; open(); }, [asked, router]);
  useEffect(() => { const check = () => { if (openReminder && !stillAsked(openReminder)) setOpenKey(null); }; check(); }, [openReminder]);
  // The person's own calendar day is known only in the browser.
  useEffect(() => { const start = () => { const now = dayOf(new Date()); setToday(now); setDay((current) => current ?? now); }; start(); }, []);
  // The + sheet saves a reminder outside this screen: read the window again.
  useEffect(() => {
    const stale = (event: Event) => {
      const saved = (event as CustomEvent<string>).detail;
      if (isDay(saved)) setDay(saved);
      setLoaded((current) => current && current !== "error" ? { ...current, stale: true } : current);
    };
    window.addEventListener(reminderSavedEvent, stale);
    return () => window.removeEventListener(reminderSavedEvent, stale);
  }, []);
  // A window of days around the open day is read once and again when the day nears its edge, after a change (stale) or on Try again (loaded cleared).
  const need = day !== null && (loaded === null || (loaded !== "error" && (loaded.stale || !withinWindow(day, loaded.range))));
  useEffect(() => {
    if (!need || !day) return;
    const controller = new AbortController(), range = windowAround(day);
    void (async () => {
      const response = await fetch(`/api/account/calendar?from=${range.from}&to=${range.to}`, { cache: "no-store", signal: controller.signal }).catch(() => null);
      if (controller.signal.aborted) return;
      setLoaded(response?.ok ? { range, data: (await response.json()) as Loaded, stale: false } : "error");
    })();
    return () => controller.abort();
  }, [need, day]);
  const data = loaded === null ? null : loaded === "error" ? "error" : loaded.data;

  const items = useMemo<CalendarItem[]>(() => data && data !== "error" ? sortItems([
    ...data.events.map((event): CalendarItem => ({ key: `event:${event.id}`, kind: "event", title: event.title, day: localDay(event.startsAt), time: localTime(event.startsAt), place: [event.rsvp === "going" ? null : t(`rsvp.${event.rsvp}`), event.location].filter(Boolean).join(" · ") || null, href: event.href })),
    ...data.prayers.map((prayer): CalendarItem => ({ key: `prayer:${prayer.id}`, kind: "prayer", title: prayer.title, day: prayer.day, time: null, place: null, href: "/account/communities" })),
    ...data.reminders.map((reminder): CalendarItem => ({ key: `reminder:${reminder.id}`, kind: "reminder", title: reminder.title, day: reminder.dueOn, time: reminder.dueTime, place: reminder.location, id: reminder.id, version: reminder.version, done: !!reminder.doneAt })),
  ]) : [], [data, t]);
  if (!day || !today) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-10 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;

  const wanted = query.trim().toLocaleLowerCase();
  // A search looks through every item read so far, whichever day is open.
  const week = weekOf(day), shown = items.filter((item) => wanted ? `${item.title} ${item.place ?? ""}`.toLocaleLowerCase().includes(wanted) : view === "week" ? week.includes(item.day) : item.day === day);
  const open = items.find((item) => item.key === openKey) ?? null;
  const fmt = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(new Date(`${value}T12:00:00`));
  // An item's time (HH:MM) in the person's own clock.
  const clock = (time: string | null) => time && new Intl.DateTimeFormat(clocks, { hour: "numeric", minute: "2-digit" }).format(new Date(`2000-01-01T${time}:00`));
  const move = (days: number) => setDay(days === 0 ? today : addDays(day, days));
  async function write(body: Record<string, unknown>) {
    setBusy(true); setError("");
    const result = await request<unknown>("/api/account/reminders", { method: "POST", body });
    setBusy(false);
    if (!result.ok) { setError(result.error); return false; }
    setLoaded((current) => current && current !== "error" ? { ...current, stale: true } : current);
    return true;
  }
  async function create(form: FormData) {
    const dueTime = String(form.get("time") ?? ""), dueOn = String(form.get("date") ?? "");
    if (!isDay(dueOn)) return;
    const fields = { title: String(form.get("title") ?? "").trim(), dueOn, dueTime: dueTime || null };
    // Editing keeps the reminder's place as it is.
    if (await write(editing ? { action: "save", id: editing.id, version: editing.version, ...fields } : { action: "create", ...fields, location: String(form.get("location") ?? "") })) { setDay(dueOn); setAdding(false); setEditing(null); setOpenKey(null); }
  }
  const chips = (["day", "week"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: view === id, onSelect: () => setView(id) }));
  const round = "size-11 rounded-full text-muted-foreground";
  const openNew = () => { setError(""); setAdding(true); };
  const groupTitle = wanted ? t("results") : view === "week" ? t("thisWeek") : fmt(day, { weekday: "short", month: "short", day: "numeric" });
  const rowOf = (item: CalendarItem) => {
    const subtitle = [item.kind === "prayer" ? t("prayer") : null, fmt(item.day, { weekday: "short", month: "short", day: "numeric" }), clock(item.time), item.place].filter(Boolean).join(" · ");
    const done = item.kind === "prayer" || !!item.done;
    return <ToolRow key={item.key} app={item.kind === "event" ? phoneAppPresentation("events") : item.kind === "prayer" ? phoneAppPresentation("prayer") : phoneAppPresentation("reminder")}
      title={item.title} titleClassName={item.done ? "line-through opacity-60" : undefined} subtitle={subtitle}
      href={item.kind === "reminder" ? undefined : item.href as string} onOpen={item.kind === "reminder" ? () => { setError(""); setOpenKey(item.key); } : undefined}
      data={{ "data-testid": "calendar-row", "data-kind": item.kind }}
      end={done ? <Check className="size-4" aria-label={t("done")} role="img" /> : <ChevronRight className="size-4" aria-hidden="true" />} />;
  };

  return <div>
    <ToolScreen search={{ value: query, onChange: setQuery, label: t("search"), placeholder: t("searchPlaceholder") }} more={[settings]} moreTitle={t("title")} add={{ label: t("newEvent"), onClick: openNew }}>
      <div className="flex items-center justify-between gap-2">
        <Month className="text-[17px] font-semibold" data-calendar-month>{fmt(day, { month: "long", year: "numeric" })}</Month>
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="ghost" className={round} aria-label={t("previous")} onClick={() => move(-7)}><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
          <Button type="button" variant="outline" className="relative h-[34px] rounded-full bg-transparent px-3.5 text-xs shadow-none after:absolute after:inset-x-0 after:-inset-y-[5px] lg:h-9" onClick={() => move(0)}>{t("today")}</Button>
          <Button type="button" variant="ghost" className={round} aria-label={t("next")} onClick={() => move(7)}><ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
          <PhoneRoundButton label={t("newEvent")} className="max-lg:hidden lg:before:inset-1" onClick={openNew}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
          {/* Desktop: Day and Week sit in the month's row. */}
          <ChipRow label={t("viewLabel")} labelHidden chips={chips} className="mx-0 ms-3 flex-nowrap px-0 max-lg:hidden" />
        </div>
      </div>
      {/* Desktop: the search the phone header offers. */}
      <InputGroup className="h-11 max-lg:hidden" data-desktop-search="">
        <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput type="search" aria-label={t("search")} placeholder={t("searchPlaceholder")} value={query} onChange={(event) => setQuery(event.target.value)} />
      </InputGroup>
      <div role="group" aria-label={t("weekLabel")} className="grid grid-cols-7 gap-1" data-calendar-week>
        {week.map((value) => {
          const has = items.some((item) => item.day === value), selected = value === day;
          return <button key={value} type="button" aria-pressed={selected} aria-label={fmt(value, { weekday: "long", month: "long", day: "numeric" })} data-day={value}
            className={cn("flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-[13px] py-[9px] text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", selected ? "bg-[var(--hv-accent-text)] text-[var(--background)]" : "bg-[var(--hv-slot)]")}
            onClick={() => { setDay(value); setView("day"); }}>
            <span aria-hidden="true">{fmt(value, { weekday: "narrow" })}</span>
            <b className="text-sm" aria-hidden="true">{Number(value.slice(8))}</b>
            <i aria-hidden="true" className={cn("size-[5px] rounded-full", has ? (selected ? "bg-[var(--background)]" : "bg-[color-mix(in_oklab,var(--primary)_65%,var(--hv-slot))]") : "bg-transparent")} />
          </button>;
        })}
      </div>
      <ChipRow label={t("viewLabel")} labelHidden chips={chips} className="mx-0 px-0 lg:hidden" />
      {/* Desktop keeps its own day heading; phones use the group's. */}
      <h2 className="text-muted-foreground text-sm font-medium max-lg:hidden">{wanted || view === "week" ? groupTitle : fmt(day, { weekday: "long", month: "long", day: "numeric" })}</h2>
      <ToolGroup title={groupTitle} add={{ label: t("newEvent"), onClick: openNew }}>
        {data === "error" ? <Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => setLoaded(null)}>{t("retry")}</Button></AlertDescription></Alert>
          : data === null ? <div aria-busy="true"><Skeleton className="h-14 w-full" /></div>
            : shown.length === 0 ? <EmptyState icon={CalendarDays} {...(wanted ? { size: "compact" as const } : { illustration: "emptyEvents" as const })} title={t(wanted ? "noMatch" : "freeDay")} description={wanted ? undefined : t("freeDayDescription")} />
              : <div data-calendar-list><ToolRows label={groupTitle}>{shown.map(rowOf)}</ToolRows></div>}
        <p className="text-muted-foreground mt-3 text-xs max-lg:hidden">{t("onlyYou")}</p>
      </ToolGroup>
    </ToolScreen>

    <ResponsivePanel name="data-calendar-detail" title={open?.title ?? ""} open={!!open && !editing} onOpenChange={(next) => { if (!next && !busy) { setOpenKey(null); setError(""); } }}>
      {open &&
        <div className="flex flex-col gap-3 pb-2">
          <SheetPanel><p className="text-sm">{[fmt(open.day, { weekday: "long", month: "long", day: "numeric" }), clock(open.time)].filter(Boolean).join(" · ")}</p>{open.place && <p className="text-muted-foreground break-words text-[13px]">{open.place}</p>}</SheetPanel>
          <p className="text-muted-foreground text-xs">{t("private")}</p>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="button" disabled={busy} className={sheetPrimary}
            onClick={async () => { if (await write({ action: "done", id: open.id, version: open.version, done: !open.done })) setOpenKey(null); }}>{open.done ? t("markNotDone") : t("markDone")}</Button>
          <Button type="button" variant="secondary" disabled={busy} className={sheetSecondary} onClick={() => { setError(""); setEditing({ id: open.id!, version: open.version!, title: open.title, day: open.day, time: open.time }); }}>{t("editReminder")}</Button>
          {open.id && <PinButton key={open.id} itemType="reminder" itemId={open.id} />}
          <ConfirmDialog trigger={<Button type="button" variant="ghost" className="text-destructive h-12 w-full rounded-[13px] text-sm font-semibold">{t("remove")}</Button>}
            title={t("removeTitle")} description={t("removeDescription")} confirmLabel={t("remove")} cancelLabel={t("cancel")}
            onConfirm={async () => { if (!(await write({ action: "delete", id: open.id, version: open.version }))) return error || t("deleteFailed"); setOpenKey(null); }} />
        </div>}
    </ResponsivePanel>

    <ResponsivePanel name="data-calendar-form" title={t(editing ? "editReminder" : "newEventTitle")} busy={busy} open={adding || !!editing} onOpenChange={(next) => { if (!next && !busy) { setAdding(false); setEditing(null); setError(""); } }}>
      {(adding || editing) &&
        <form className={quickFormClass} onSubmit={(event) => { event.preventDefault(); void create(new FormData(event.currentTarget)); }}>
          <QuickField id="cal-title" label={t(editing ? "reminder" : "eventName")}><Input id="cal-title" name="title" required maxLength={200} autoComplete="off" defaultValue={editing?.title ?? ""} /></QuickField>
          <div className="grid grid-cols-2 gap-3">
            <QuickField id="cal-date" label={t("date")}><DatePicker id="cal-date" name="date" required defaultValue={editing?.day ?? day} /></QuickField>
            <QuickField id="cal-time" label={quick("time")} optional={quick("optional")}><Input id="cal-time" name="time" type="time" defaultValue={editing?.time ?? ""} /></QuickField>
          </div>
          {!editing && <QuickField id="cal-place" label={t("location")} optional={quick("optional")}><Input id="cal-place" name="location" maxLength={200} autoComplete="off" /></QuickField>}
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <p className="text-muted-foreground text-xs">{t("private")}</p>
          <Button type="submit" disabled={busy} className={sheetPrimary}>{busy ? t("saving") : t(editing ? "saveChanges" : "addToCalendar")}</Button>
        </form>}
    </ResponsivePanel>
  </div>;
}
