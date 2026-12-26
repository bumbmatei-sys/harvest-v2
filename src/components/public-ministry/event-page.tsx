/** One public event as a page (founder's drawing): the shared visitor view with the answer buttons, at its own address for sharing and the sign-in return. */
"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, CalendarDays, Check, Clock, Share2, X } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Button } from "@/components/ui/button";
import type { CalmCoverVariant } from "@/components/cards/calm-cover";
import { CoverArt, VisitorEvent } from "@/components/events/visitor-event";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useAppBase } from "@/components/public-ministry/app-base";
import { PublicRsvp, type Answer } from "@/components/public-ministry/public-rsvp";
import { calendarText, calendarTimestamp } from "@/lib/event-calendar";
import { mapsHref } from "@/lib/link-in-bio";
import type { PublicEvent, PublicMinistryModel } from "@/lib/public-ministry";
import { notify } from "@/lib/toast";

/** The visitor's own calendar file, from the listed facts only. */
function calendarFile(event: PublicEvent, url: string, place: string | null) {
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Harvest//Events//EN", "BEGIN:VEVENT", `UID:${event.id}@events.harvest`,
    `DTSTAMP:${calendarTimestamp(event.startsAt)}`, `DTSTART:${calendarTimestamp(event.startsAt)}`, `DTEND:${calendarTimestamp(event.endsAt)}`,
    `SUMMARY:${calendarText(event.title)}`, ...(place ? [`LOCATION:${calendarText(place)}`] : []), `URL:${url}`, "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

export function EventPage({ model, event, coverUrl, landscape, ended, suggested }: { /** The answer the person tapped in an email, kept through sign-in. */ suggested?: "going" | "not_going"; model: PublicMinistryModel; event: PublicEvent; /** The event's own picture under our address, when it may be shown. */ coverUrl: string | null; /** Which drawn landscape stands in without one. */ landscape?: CalmCoverVariant; ended: boolean }) {
  const t = useTranslations("PublicMinistry"), words = useTranslations("PublicEvent"), locale = useLocale(), app = useAppBase(), [broken, setBroken] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null), [changing, setChanging] = useState(false);
  // An email's answer that is not yet the stored one keeps the buttons on screen until the person presses one.
  const [pending, setPending] = useState(suggested);
  const answered = !ended && answer !== null && !changing && !(pending && answer !== pending);
  const base = `/@${encodeURIComponent(model.handle)}`, path = `${base}/events/${encodeURIComponent(event.slug)}`, url = `${model.shareUrl}/events/${encodeURIComponent(event.slug)}`;
  const place = event.online ? t("online") : event.location;
  async function share() {
    if (navigator.share) { await navigator.share({ title: event.title, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); notify.success(t("linkCopied")); } catch { notify.error(t("copyFailed")); }
  }
  function addToCalendar() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([calendarFile(event, url, place)], { type: "text/calendar" }));
    link.download = `${event.slug}.ics`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  const row = answer && <div className="flex min-h-14 items-center gap-3 border-b border-[var(--hv-row-line)] px-3 py-2" data-answer-row="">
    <AppTile app={answer === "going" ? { icon: Check, tone: "green" } : answer === "waitlisted" ? { icon: Clock, tone: "orange" } : { icon: X, tone: "rose" }} className="size-9" />
    <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{answer === "waitlisted" ? t("waiting") : words(answer === "going" ? "youGoing" : "youNotGoing")}</span>{answer === "waitlisted" && <span className="block text-xs text-muted-foreground">{t("waitingHint")}</span>}</span>
    {answer !== "waitlisted" && <Button type="button" variant="ghost" className="-me-1 min-h-11 shrink-0 rounded-full px-2 font-semibold text-primary" onClick={() => setChanging(true)}>{words("change")}</Button>}
  </div>;
  const calendar = <Button type="button" variant="outline" data-round="" className="min-h-12 w-full rounded-full border-transparent bg-card font-semibold shadow-soft" onClick={addToCalendar}><CalendarDays aria-hidden="true" />{words("addToCalendar")}</Button>;
  return <div data-public-ministry className="min-h-dvh bg-background text-foreground" lang={locale}>
    <main id="main-content" className="relative mx-auto max-w-[520px] pb-32 sm:pt-4 lg:max-w-[1040px] lg:pb-10">
      {/* Over the cover on a phone; its own row above the two columns on a computer. */}
      <div className="absolute inset-x-3 top-3 z-10 flex items-center justify-between sm:top-7 lg:static lg:mb-3 lg:px-4">
        <PhoneRoundButton asChild className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={t("backToMinistry", { name: model.name })}><a href={base}><ArrowLeft aria-hidden="true" className="size-5 rtl:rotate-180" /></a></PhoneRoundButton>
        <PhoneRoundButton className="size-[46px] before:inset-0 lg:size-11 lg:before:inset-[3px]" label={t("share")} onClick={() => void share()}><Share2 aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>
      <VisitorEvent heading="h1" wide cover={<CoverArt seed={event.slug} variant={landscape} url={broken ? null : coverUrl} onError={() => setBroken(true)} testId="public-cover" className="h-56 sm:rounded-t-[25px] lg:h-80" />} title={event.title} ministry={{ name: model.name, logoUrl: model.logoUrl }}
        startsAt={event.startsAt} endsAt={event.endsAt} timeZone={event.timeZone} place={place} directionsHref={!event.online && event.location ? mapsHref(event.location) : undefined}
        onAddToCalendar={ended ? undefined : addToCalendar} description={event.description}
        answer={answered ? { row, online: event.online, onlineHint: answer === "going" ? words("onlineOnlyGoing") : undefined,
          seats: answer === "waitlisted" && event.full && event.capacity !== null ? t("seatsTaken", { count: event.capacity }) : undefined } : undefined}
        repeats={event.repeats ? t("repeats", { frequency: event.repeats }) : undefined}
        dates={event.dates?.map((date) => ({ key: date.slug, startsAt: date.startsAt, cancelled: date.cancelled, current: date.slug === event.slug,
          href: date.cancelled ? undefined : `${base}/events/${encodeURIComponent(date.slug)}` }))}>
        {event.going !== null && <p className="text-xs text-muted-foreground">{t("goingOf", { going: event.going, capacity: event.capacity ?? 0, hasCapacity: event.capacity === null ? "no" : "yes" })}</p>}
        {ended ? <p className="text-sm text-muted-foreground">{t("eventEnded")}</p>
          : <PublicRsvp handle={model.handle} slug={event.slug} waitlist={Boolean(event.waitlist) && event.capacity !== null} full={Boolean(event.full)} online={event.online} signedIn={model.signedIn} suggested={pending} signInHref={`${app}/sign-in?next=${encodeURIComponent(suggested ? `${path}?answer=${suggested === "going" ? "going" : "not-going"}` : path)}`} repeats={(event.dates?.filter((date) => !date.cancelled).length ?? 0) > 1} dock changing={changing || Boolean(pending && answer && answer !== pending)} calendar={calendar}
            onAnswer={(next, chosen) => { setAnswer(next); if (chosen) { setChanging(false); setPending(undefined); } }} />}
      </VisitorEvent>
    </main>
  </div>;
}
