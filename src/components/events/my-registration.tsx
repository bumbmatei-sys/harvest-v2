/* Built to the founder's drawing (docs/design/reference/missing-screens, screens-3 "event") from the shared phone header, card, app tiles and buttons and the check-in code of "My pass". No kit code. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, CalendarDays, ChevronRight, MapPin, Video } from "lucide-react";
import { placeLines, useEventWhen } from "@/components/events/event-when";
import { PassCode } from "@/components/events/check-in/pass-dialog";
import { JoinOnline } from "@/components/events/join-online";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCheckInPass } from "@/lib/event-checkin/client";
import { mapsHref } from "@/lib/link-in-bio";
import type { PhoneTone } from "@/lib/phone-apps";
import type { MyEvent } from "@/server/my-events";
import { goUp } from "@/lib/go-up";

function Line({ icon, tone, title, detail, href }: { icon: typeof Bell; tone: PhoneTone; title: string; detail?: string; href?: string }) {
  const body = <><AppTile app={{ icon, tone }} className="size-9" />
    <span className="min-w-0 flex-1"><span className="block text-sm font-medium break-words" suppressHydrationWarning>{title}</span>{detail && <span className="block text-xs break-words text-muted-foreground" suppressHydrationWarning>{detail}</span>}</span>
    {href && <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" />}</>;
  const row = "flex min-h-14 items-center gap-3 border-b border-border px-3 py-2 last:border-b-0";
  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className={`${row} outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50`}>{body}</a> : <div className={row}>{body}</div>;
}

export function MyRegistrationScreen({ event, person, changeHref }: { event: MyEvent; person: string; /** Where the answer is given; none for a cancelled event. */ changeHref: string | null }) {
  const t = useTranslations("MyRegistration"), router = useRouter();
  const cancelled = event.status === "cancelled", zone = event.timeZone;
  const [code, setCode] = useState<{ token?: string; failed?: boolean }>({});
  useEffect(() => {
    if (!event.passPath) return;
    let live = true;
    void getCheckInPass(event.tenantId, event.eventId).then((result) => { if (live) setCode(result.ok ? { token: result.data.token } : { failed: true }); });
    return () => { live = false; };
  }, [event.passPath, event.tenantId, event.eventId]);
  const state = cancelled ? t("cancelled") : t(event.rsvp === "going" ? "going" : event.rsvp === "maybe" ? "maybe" : "waiting");
  const when = useEventWhen(event.startsAt, event.endsAt, zone);
  const place = event.location ? placeLines(event.location) : null;
  const minutes = event.reminderMinutes;
  const reminder = !minutes || cancelled ? null : minutes % 1440 === 0 ? t("daysBefore", { count: minutes / 1440 }) : minutes % 60 === 0 ? t("hoursBefore", { count: minutes / 60 }) : t("minutesBefore", { count: minutes });
  return <main id="main-content" className="mx-auto min-h-dvh max-w-[520px] bg-background pb-10" data-registration="">
    <div className="phone-header-curve phone-header-pin mb-3" data-registration-state=""><PhoneDetailHeader title={event.title} subtitle={state} backLabel={t("back")} onBack={() => goUp(router, "/account/events")} /></div>
    <div className="space-y-3 px-4">
      {cancelled && event.cancelMessage && <div className="rounded-[18px] bg-foreground/[0.05] px-4 py-3" data-cancel-message="">{event.hostName && <p className="mb-1 text-xs text-muted-foreground" data-cancel-from="">{t("from", { name: event.hostName })}</p>}
        <p className="text-sm whitespace-pre-line break-words">{event.cancelMessage}</p></div>}
      {event.passPath && <Card className="items-center gap-2 px-4 py-5 text-center shadow-soft" data-registration-code="">
        {code.token ? <PassCode token={code.token} label={t("passQr", { title: event.title })} /> : code.failed ? <p role="alert" className="text-sm text-muted-foreground">{t("passFailed")}</p> : <Skeleton className="aspect-square w-full max-w-56" />}
        <p className="text-base font-semibold">{t("atDoor")}</p><p className="text-sm text-muted-foreground">{person}</p>
      </Card>}
      <Card className="gap-0 overflow-hidden p-0 shadow-soft">
        <Line icon={CalendarDays} tone="blue" title={when.title} detail={when.detail} />
        {event.location && place ? <Line icon={MapPin} tone="green" title={place.name} detail={place.address} href={mapsHref(event.location)} />
          : <Line icon={Video} tone="violet" title={t("online")} detail={!cancelled && event.rsvp === "going" ? t("onlineOnlyGoing") : undefined} />}
        {reminder && <Line icon={Bell} tone="orange" title={t("reminder")} detail={reminder} />}
      </Card>
      {!cancelled && event.rsvp === "going" && <JoinOnline address={`/api/account/events/${event.tenantId}/${event.eventId}/link`} />}
      {!cancelled && <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="outline" data-round="" className="min-h-12 rounded-full font-semibold"><a href={event.calendarPath} download><CalendarDays aria-hidden="true" />{t("calendar")}</a></Button>
        {changeHref && <Button asChild variant="outline" data-round="" className="min-h-12 rounded-full font-semibold"><a href={changeHref}>{t("change")}</a></Button>}
      </div>}
    </div>
  </main>;
}
