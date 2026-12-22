"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Bell, CalendarDays, Check, ChevronLeft, ChevronRight, HeartHandshake, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, dayOf, forgetOpenItem, isDay, reminderSavedEvent, stillAsked, localDay, localTime, sortItems, weekOf, windowAround, withinWindow, type CalendarItem } from "@/lib/personal-calendar";
import { request } from "@/hooks/use-request";
import type { PersonalCalendar as Loaded } from "@/server/personal-calendar";
import { ChatListRow } from "@/components/chat/chat-list-row";
import { ChipRow } from "@/components/discover/discover-chips";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type View = "day" | "week";

/**
 * Calendar (navigation reference, Personal → Calendar): the month and year with previous, Today and next, a week strip with a dot on days that have something, Day and
 * Week, and that day's (or week's) items: the events the person is going to and their private reminders. A reminder opens a sheet to mark it done or delete it; the plus
 * adds one. Events read through each joined community's member event list; reminders are the person's own (`/api/account/reminders`, row-level security by user).
 */
export function PersonalCalendar({ openReminder, startDay }: { /** A reminder to show at once, on `startDay` (a link from Home, Saved or Activity). */ openReminder?: string; startDay?: string } = {}) {
  const router = useRouter(), t = useTranslations("MyCalendar"), shell = useTranslations("ComponentsAppShell"), locale = useLocale();
  const [today, setToday] = useState<string | null>(null), [day, setDay] = useState<string | null>(startDay && isDay(startDay) ? startDay : null), [view, setView] = useState<View>("day");
  const [loaded, setLoaded] = useState<{ range: { from: string; to: string }; data: Loaded; stale: boolean } | "error" | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(openReminder ? `reminder:${openReminder}` : null);
  // The reminder being edited, as it was when Edit was tapped: the form and the save use only this, so a failed read or a newer version never turns it into a new one.
  const [editing, setEditing] = useState<{ id: string; version: number; title: string; day: string; time: string | null } | null>(null), [adding, setAdding] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { if (openKey === null) forgetOpenItem(); }, [openKey]);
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
    ...data.events.map((event): CalendarItem => ({ key: `event:${event.id}`, kind: "event", title: event.title, day: localDay(event.startsAt), time: localTime(event.startsAt), place: event.location, href: event.href })),
    ...data.prayers.map((prayer): CalendarItem => ({ key: `prayer:${prayer.id}`, kind: "prayer", title: prayer.title, day: prayer.day, time: null, place: null, href: "/account/prayer" })),
    ...data.reminders.map((reminder): CalendarItem => ({ key: `reminder:${reminder.id}`, kind: "reminder", title: reminder.title, day: reminder.dueOn, time: reminder.dueTime, place: null, id: reminder.id, version: reminder.version, done: !!reminder.doneAt })),
  ]) : [], [data]);
  if (!day || !today) return <div className="space-y-4" aria-busy="true"><Skeleton className="h-10 w-full" /><Skeleton className="h-16 w-full" /><Skeleton className="h-40 w-full" /></div>;

  const week = weekOf(day), shown = items.filter((item) => view === "week" ? week.includes(item.day) : item.day === day);
  const open = items.find((item) => item.key === openKey) ?? null;
  const fmt = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(new Date(`${value}T12:00:00`));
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
    if (await write(editing ? { action: "save", id: editing.id, version: editing.version, ...fields } : { action: "create", ...fields })) { setDay(dueOn); setAdding(false); setEditing(null); setOpenKey(null); }
  }
  const chips = (["day", "week"] as const).map((id) => ({ id, label: t(`chips.${id}`), active: view === id, onSelect: () => setView(id) }));
  const round = "bg-[var(--hv-slot)] size-11 rounded-full";
  const rowOf = (item: CalendarItem) => {
    const meta = [view === "week" ? fmt(item.day, { weekday: "short", day: "numeric" }) : null, item.time, item.place].filter(Boolean).join(" · ");
    const body = { avatar: <AppTile app={item.kind === "event" ? { icon: CalendarDays, tone: "rose" } : item.kind === "prayer" ? { icon: HeartHandshake, tone: "violet" } : { icon: Bell, tone: "violet" }} />, name: <span className={cn(item.done && "line-through opacity-60")}>{item.title}</span>,
      preview: <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">{[t(item.kind), meta].filter(Boolean).join(" · ")}</span> };
    if (item.kind !== "reminder") return <ChatListRow key={item.key} active={null} onSelect={() => router.push(item.href as string)} className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium"
      buttonProps={{ "data-testid": "calendar-row", "data-kind": item.kind }} trailing={item.kind === "prayer" ? <Check className="text-muted-foreground size-4" aria-label={t("done")} role="img" /> : <ChevronRight className="text-muted-foreground size-4" aria-hidden="true" />} {...body} />;
    return <ChatListRow key={item.key} active={null} onSelect={() => { setError(""); setOpenKey(item.key); }} className="pe-0" buttonClassName="min-h-14 items-center gap-3 px-0 py-2" nameClassName="text-sm font-medium"
      buttonProps={{ "data-testid": "calendar-row", "data-kind": "reminder" }} trailing={item.done ? <Check className="text-muted-foreground size-4" aria-label={t("done")} role="img" /> : <ChevronRight className="text-muted-foreground size-4" aria-hidden="true" />} {...body} />;
  };

  return <div className="space-y-4">
    <PhoneListHead className="flex min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-page-title font-semibold tracking-tight" data-calendar-month>{fmt(day, { month: "long", year: "numeric" })}</h1>
        <div className="flex items-center gap-2" {...phoneListSlot("actions")}>
          <Button type="button" variant="ghost" className={round} aria-label={t("previous")} onClick={() => move(-7)}><ChevronLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
          <Button type="button" variant="ghost" className="bg-[var(--hv-slot)] h-11 rounded-full px-4 text-sm" onClick={() => move(0)}>{t("today")}</Button>
          <Button type="button" variant="ghost" className={round} aria-label={t("next")} onClick={() => move(7)}><ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" /></Button>
          <PhoneRoundButton label={t("newReminder")} data-list-add onClick={() => { setError(""); setAdding(true); }}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
        </div>
      </div>
      <div role="group" aria-label={t("weekLabel")} className="grid grid-cols-7 gap-1" data-calendar-week>
        {week.map((value) => {
          const has = items.some((item) => item.day === value), selected = value === day;
          return <button key={value} type="button" aria-pressed={selected} aria-label={fmt(value, { weekday: "long", month: "long", day: "numeric" })} data-day={value}
            className={cn("flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl text-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", selected ? "bg-foreground text-background" : "bg-[var(--hv-slot)]")}
            onClick={() => { setDay(value); setView("day"); }}>
            <span aria-hidden="true">{fmt(value, { weekday: "narrow" })}</span>
            <b className="text-base" aria-hidden="true">{Number(value.slice(8))}</b>
            <i aria-hidden="true" className={cn("size-1.5 rounded-full", has ? (selected ? "bg-background" : "bg-[var(--primary)]") : "bg-transparent")} />
          </button>;
        })}
      </div>
      <div {...phoneListSlot("chips")}><ChipRow label={t("viewLabel")} labelHidden chips={chips} className="mx-0 px-0" /></div>
    </PhoneListHead>
    {data === "error" ? <Alert variant="destructive" role="alert"><AlertDescription>{t("loadFailed")} <Button type="button" variant="link" onClick={() => setLoaded(null)}>{t("retry")}</Button></AlertDescription></Alert>
      : data === null ? <div aria-busy="true"><Skeleton className="h-14 w-full" /></div>
        : <section aria-label={view === "week" ? t("thisWeek") : fmt(day, { weekday: "long", month: "long", day: "numeric" })}>
          <h2 className="text-muted-foreground mb-1 text-sm font-medium">{view === "week" ? t("thisWeek") : fmt(day, { weekday: "long", month: "long", day: "numeric" })}</h2>
          {shown.length === 0 ? <EmptyState icon={CalendarDays} title={t("freeDay")} description={t("freeDayDescription")} />
            : <ul className="flex flex-col" data-calendar-list>{shown.map(rowOf)}</ul>}
        </section>}
    <p className="text-muted-foreground text-xs">{t("onlyYou")}</p>

    <PhoneSheet open={!!open && !editing} onOpenChange={(next) => { if (!next && !busy) { setOpenKey(null); setError(""); } }}>
      {open && <PhoneSheetContent title={open.title} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-calendar-detail>
        <div className="flex flex-col gap-3 pb-2">
          <p className="text-muted-foreground text-sm">{[fmt(open.day, { weekday: "long", month: "long", day: "numeric" }), open.time].filter(Boolean).join(" · ")}</p>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="button" disabled={busy} className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90"
            onClick={async () => { if (await write({ action: "done", id: open.id, version: open.version, done: !open.done })) setOpenKey(null); }}>{open.done ? t("markNotDone") : t("markDone")}</Button>
          <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-[13px] text-sm font-semibold" onClick={() => { setError(""); setEditing({ id: open.id!, version: open.version!, title: open.title, day: open.day, time: open.time }); }}>{t("editReminder")}</Button>
          <ConfirmDialog trigger={<Button type="button" variant="ghost" className="text-destructive h-12 w-full rounded-[13px] text-sm font-semibold">{t("deleteReminder")}</Button>}
            title={t("deleteTitle")} description={t("deleteDescription")} confirmLabel={t("deleteReminder")} cancelLabel={t("cancel")}
            onConfirm={async () => { if (!(await write({ action: "delete", id: open.id, version: open.version }))) return error || t("deleteFailed"); setOpenKey(null); }} />
        </div>
      </PhoneSheetContent>}
    </PhoneSheet>

    <PhoneSheet open={adding || !!editing} onOpenChange={(next) => { if (!next && !busy) { setAdding(false); setEditing(null); setError(""); } }}>
      {(adding || editing) && <PhoneSheetContent title={t(editing ? "editReminder" : "newReminderTitle")} closeLabel={shell("phoneBack")} className="max-h-[92dvh]" data-calendar-form>
        <form className="flex flex-col gap-4 pt-3 pb-2 [&_input]:h-11" onSubmit={(event) => { event.preventDefault(); void create(new FormData(event.currentTarget)); }}>
          <Field className="gap-1.5"><FieldLabel htmlFor="cal-title">{t("reminderFor")}</FieldLabel><Input id="cal-title" name="title" required maxLength={200} autoComplete="off" defaultValue={editing?.title ?? ""} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field className="gap-1.5"><FieldLabel htmlFor="cal-date">{t("date")}</FieldLabel><Input id="cal-date" name="date" type="date" required defaultValue={editing?.day ?? day} /></Field>
            <Field className="gap-1.5"><FieldLabel htmlFor="cal-time">{t("time")}<span className="text-muted-foreground ms-1 text-xs font-normal">{t("optional")}</span></FieldLabel><Input id="cal-time" name="time" type="time" defaultValue={editing?.time ?? ""} /></Field>
          </div>
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          <Button type="submit" disabled={busy} className="h-12 w-full rounded-[13px] bg-foreground text-sm font-semibold text-background hover:bg-foreground/90 disabled:opacity-40">{busy ? t("saving") : t(editing ? "saveChanges" : "saveReminder")}</Button>
        </form>
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}
