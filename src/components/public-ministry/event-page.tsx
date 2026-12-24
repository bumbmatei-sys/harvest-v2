/** One public event as a page (founder's drawing): the shared visitor view with the answer buttons, at its own address for sharing and the sign-in return. */
"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, Share2 } from "lucide-react";
import type { CalmCoverVariant } from "@/components/cards/calm-cover";
import { CoverArt, VisitorEvent } from "@/components/events/visitor-event";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PublicRsvp } from "@/components/public-ministry/public-rsvp";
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

export function EventPage({ model, event, coverUrl, landscape, ended }: { model: PublicMinistryModel; event: PublicEvent; /** The event's own picture under our address, when it may be shown. */ coverUrl: string | null; /** Which drawn landscape stands in without one. */ landscape?: CalmCoverVariant; ended: boolean }) {
  const t = useTranslations("PublicMinistry"), locale = useLocale(), [broken, setBroken] = useState(false);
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
        repeats={event.repeats ? t("repeats", { frequency: event.repeats }) : undefined}
        dates={event.dates?.map((date) => ({ key: date.slug, startsAt: date.startsAt, cancelled: date.cancelled, current: date.slug === event.slug,
          href: date.cancelled ? undefined : `${base}/events/${encodeURIComponent(date.slug)}` }))}>
        {event.going !== null && <p className="text-xs text-muted-foreground">{t("goingOf", { going: event.going, capacity: event.capacity ?? 0, hasCapacity: event.capacity === null ? "no" : "yes" })}</p>}
        {ended ? <p className="text-sm text-muted-foreground">{t("eventEnded")}</p>
          : <PublicRsvp handle={model.handle} slug={event.slug} waitlist={Boolean(event.waitlist) && event.capacity !== null} full={Boolean(event.full)} online={event.online} signedIn={model.signedIn} signInHref={`/sign-in?next=${encodeURIComponent(path)}`} repeats={(event.dates?.filter((date) => !date.cancelled).length ?? 0) > 1} dock />}
      </VisitorEvent>
    </main>
  </div>;
}
