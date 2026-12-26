/** Harvest-owned: a booking's day and hours, as soft rows. No kit code of its own. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, MapPin, Phone, Video } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Card, Row } from "@/components/bookings/row";
import { dayPrint, zoneDay } from "@/lib/booking-ui";
import type { VisitorBooking } from "@/lib/booking";

export function VisitorWhen({ booking, zone, link = false }: { booking: VisitorBooking; zone: string; /** Video: offer the way in. */ link?: boolean }) {
  const t = useTranslations("Booking.visitor"), format = useFormatter();
  const clock = (iso: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone: zone });
  return <Card className="text-start">
    <Row lead={<AppTile app={{ icon: CalendarDays, tone: "blue" }} />} title={format.dateTime(dayPrint(zoneDay(booking.startsAt, zone)), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
      line={`${clock(booking.startsAt)} – ${clock(booking.endsAt)}`} />
    {booking.place === "in_person" && booking.address && <Row lead={<AppTile app={{ icon: MapPin, tone: "gold" }} />} title={booking.address} line={booking.directions || undefined} />}
    {booking.place === "phone" && <Row lead={<AppTile app={{ icon: Phone, tone: "green" }} />} title={t("theyCall")} />}
    {booking.place === "video" && (link && booking.join
      ? <li><a href={booking.join} className="flex min-h-16 items-center gap-3 px-3.5 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><AppTile app={{ icon: Video, tone: "violet" }} />{t("join")}</a></li>
      : <Row lead={<AppTile app={{ icon: Video, tone: "violet" }} />} title={t("videoCall")} />)}
  </Card>;
}
