/** The team's page for one published or cancelled event (founder's drawing, docs/design/reference/events): cover, status, guests and check-in, then its dates. Harvest composition of shared tiles and the installed shadcn parts. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Ban, ChevronRight, Copy, Ellipsis, Pencil, Repeat, SquareCheck, Users } from "lucide-react";
import { builderMainButton } from "@/components/builder/builder-phone";
import { NextStep, NextStepForm, NextStepItems } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { useCrmRequest } from "@/components/crm/request";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { CoverArt, DayTile, eventCard } from "@/components/events/visitor-event";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Progress } from "@/components/ui/progress";
import { monthlyParts } from "@/lib/event-series";
import { toLocalInput, type EventItem } from "@/lib/event-view";
import { cn } from "@/lib/utils";
import type { SeriesInfo } from "@/server/events";
import { UpLink } from "@/components/shared/up-link";

type DateRow = { id: string; startsAt: string; cancelled: boolean; going: number };

export function EventTeam({ tenantId, event, going, listHref, checkIn, nextSteps = [], after }: { /** Drawn last (the linked services). */ after?: React.ReactNode; tenantId: string; event: EventItem; /** Who is going, for a single event. */ going: number; listHref: string; checkIn: boolean; /** "Next step" actions this member may take. */ nextSteps?: NextStepAction[] }) {
  const [stepping, setStepping] = useState<NextStepAction | null>(null);
  const t = useTranslations("EventBuilder"), events = useTranslations("Events"), format = useFormatter(), locale = useLocale(), request = useCrmRequest();
  const endpoint = `/api/workspaces/${tenantId}/events`, base = `${listHref}/${event.id}`, cancelled = event.status === "cancelled", series = event.series ?? null;
  const cover = useEventCoverUrl(`${endpoint}/${event.id}`, event.coverFileId ?? null);
  const [dates, setDates] = useState<DateRow[]>(series ? [] : [{ id: event.id, startsAt: event.startsAt, cancelled, going }]);
  const [all, setAll] = useState(false), [limits, setLimits] = useState<Record<string, number | null>>({ [event.id]: event.capacity });
  const isSeries = !!series;
  useEffect(() => {
    if (!isSeries) return;
    let live = true;
    // Opening a series makes the dates that have come due, then lists them.
    void request(`${endpoint}/${event.id}/series`, { method: "PATCH", body: { action: "extend" } })
      .then(() => request<{ series: SeriesInfo | null }>(`${endpoint}/${event.id}/series`, { method: "GET" }))
      .then((result) => { if (live && result.ok && result.data.series) setDates(result.data.series.dates.map((date) => ({ id: date.id, startsAt: date.startsAt, cancelled: date.status === "cancelled", going: date.going }))); });
    return () => { live = false; };
  }, [isSeries, endpoint, event.id, request]);
  const shown = all ? dates : dates.filter((date, index) => index < 5 || date.id === event.id);
  // Each date keeps its own number of places.
  const missing = shown.filter((date) => !(date.id in limits)).map((date) => date.id).join();
  useEffect(() => {
    if (!missing) return;
    let live = true;
    void Promise.all(missing.split(",").map(async (id) => { const result = await request<EventItem>(`${endpoint}/${id}`, { method: "GET" }); return [id, result.ok ? result.data.capacity : null] as const; }))
      .then((found) => { if (live) setLimits((current) => ({ ...current, ...Object.fromEntries(found) })); });
    return () => { live = false; };
  }, [missing, endpoint, request]);

  const time = format.dateTime(new Date(event.startsAt), { hour: "numeric", minute: "2-digit", timeZone: event.timeZone });
  const summary = series ? t("repeatsAt", { frequency: events(`repeat.${series.frequency}`, monthlyParts(toLocalInput(event.startsAt, event.timeZone).slice(0, 10), locale)), time })
    : t("dayAt", { day: format.dateTime(new Date(event.startsAt), { weekday: "long", day: "numeric", month: "long", timeZone: event.timeZone }), time });
  const back = <PhoneRoundButton asChild className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={t("back")}><UpLink href={listHref}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></UpLink></PhoneRoundButton>;
  const tiles = [
    { id: "guests", label: t("guests"), icon: Users, href: `${base}/roster`, tone: "text-[var(--hv-tile-green)]" },
    ...(checkIn && !cancelled ? [{ id: "check-in", label: t("checkIn"), icon: SquareCheck, href: `${base}/roster?view=check-in`, tone: "text-[var(--hv-blue)]" }] : []),
  ];
  const edit = !cancelled && <Button asChild data-round="" className={cn(builderMainButton, "w-full")}><Link href={`${base}/edit`} data-event-edit=""><Pencil aria-hidden="true" />{t("edit")}</Link></Button>;

  return <div className={cn("flex min-w-0 flex-col gap-3 lg:pb-6", edit && "pb-24")} data-builder-screen="" data-tablet-screen="editor" data-event-team="">
    <header className="flex items-center justify-between gap-2">{back}
      <div className="flex items-center gap-2">
      <NextStep tenantId={tenantId} actions={nextSteps} className="max-lg:hidden" />
      {/* The computer keeps the main button in the header, as the editor does; the phone has it at the bottom. */}
      {!cancelled && <Button asChild data-round="" className="hidden h-11 rounded-full px-6 font-semibold lg:inline-flex"><Link href={`${base}/edit`} data-event-edit=""><Pencil aria-hidden="true" />{t("edit")}</Link></Button>}
      <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={events("eventActions")} data-event-menu=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56" sheetTitle={events("eventActions")}>
          <div className="lg:hidden"><NextStepItems actions={nextSteps} onPick={setStepping} /></div>
          <DropdownMenuItem asChild className="min-h-11"><Link href={`${listHref}/new?from=${event.id}`}><Copy aria-hidden="true" />{events("duplicate")}</Link></DropdownMenuItem>
          {series && <DropdownMenuItem asChild className="min-h-11"><Link href={`${base}/edit?do=end`}><Repeat aria-hidden="true" />{events("repeat.change")}</Link></DropdownMenuItem>}
          {!cancelled && <DropdownMenuItem asChild variant="destructive" className="min-h-11"><Link href={`${base}/edit?do=cancel`}><Ban aria-hidden="true" />{events("cancelEvent")}</Link></DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>
      </div>
    </header>
    <div className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="grid min-w-0 gap-3">
        <div className={cn(eventCard, "flex items-center gap-3 p-3")}>
          <CoverArt seed={event.id} url={event.coverFileId ? cover.url : null} onError={cover.failed} className="size-21 shrink-0 rounded-[14px]" />
          <div className="min-w-0 space-y-1">
            {/* The list shell hides every h1 on a phone, so the title people see sits beside the one screen readers read. */}
            <h1 className="sr-only">{event.title}</h1>
            <p aria-hidden="true" data-phone-keep="" className="text-xl font-bold tracking-tight break-words">{event.title}</p>
            <p data-phone-keep="" className="text-sm text-muted-foreground" suppressHydrationWarning>{summary}</p>
            <StatusBadge tone={cancelled ? "danger" : "success"} label={cancelled ? events("phases.cancelled") : t("published")} />
          </div>
        </div>
        <ul className={cn("grid gap-2", tiles.length > 1 ? "grid-cols-2" : "grid-cols-1")}>{tiles.map(({ id, label, icon: Icon, href, tone }) => <li key={id}>
          <Link href={href} prefetch={false} data-event-tile={id} className={cn(eventCard, "flex min-h-18 flex-col items-center justify-center gap-1.5 text-sm font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")}><Icon aria-hidden="true" className={cn("size-5", tone)} />{label}</Link>
        </li>)}</ul>
      </div>
      <section aria-labelledby="event-dates" className="grid min-w-0 gap-2">
        <h2 id="event-dates" className="text-base font-semibold">{series ? events("repeat.dates") : t("date")}</h2>
        <ul className={eventCard}>{shown.map((date) => { const limit = limits[date.id]; return <li key={date.id} className="border-b border-[var(--hv-row-line)] last:border-b-0" data-event-date-row="">
          <Link href={date.id === event.id ? `${base}/roster` : `${listHref}/${date.id}`} prefetch={false} aria-current={date.id === event.id ? "true" : undefined}
            className="flex min-h-17 items-center gap-3 px-3 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
            <DayTile at={date.startsAt} timeZone={event.timeZone} cancelled={date.cancelled} />
            <span className="min-w-0 flex-1 space-y-1.5">
              <span className={cn("block text-sm", date.cancelled && "text-muted-foreground")}>{date.cancelled ? events("phases.cancelled") : limit ? t("goingOf", { going: date.going, capacity: limit }) : t("going", { count: date.going })}</span>
              {!date.cancelled && !!limit && <Progress value={Math.min(100, (date.going / limit) * 100)} aria-label={t("goingOf", { going: date.going, capacity: limit })} className="h-1.5 bg-muted [&_[data-slot=progress-indicator]]:bg-[var(--hv-tile-green)]" />}
            </span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
          </Link></li>; })}</ul>
        {shown.length < dates.length && <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => setAll(true)}>{events("repeat.showAll")}</Button>}
      </section>
    </div>
    {stepping && <NextStepForm tenantId={tenantId} action={stepping} onClose={() => setStepping(null)} />}
    {edit && <div className="fixed inset-x-0 bottom-0 z-20 bg-[linear-gradient(transparent,var(--background)_34%)] px-4 pt-4 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden">{edit}</div>}
    {after}
  </div>;
}
