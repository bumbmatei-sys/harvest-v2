/** Harvest-owned: a booking's day and hours, as soft rows. No kit code of its own. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, MapPin, Phone, Video } from "lucide-react";
import { Card, Chevron, Lines, Row, Tile, rowBody, rowLine } from "@/components/bookings/row";
import { mapsHref } from "@/lib/link-in-bio";
import { dayPrint, hourSpan, zoneDay } from "@/lib/booking-ui";
import type { VisitorBooking } from "@/lib/booking";

export function VisitorWhen({ booking, zone, link = false }: { booking: VisitorBooking; zone: string; /** Video: offer the way in. */ link?: boolean }) {
  const t = useTranslations("Booking.visitor"), format = useFormatter();
  const clock = (iso: string) => format.dateTime(new Date(iso), { hour: "numeric", minute: "2-digit", timeZone: zone });
  const [from, to] = hourSpan(clock(booking.startsAt), clock(booking.endsAt)), span = { from, to };
  // The place in two lines: the ministry, then its address without the name said twice.
  const street = booking.address.startsWith(`${booking.ministry}, `) ? booking.address.slice(booking.ministry.length + 2) : booking.address;
  return <Card className="text-start">
    <Row lead={<Tile icon={CalendarDays} tone="blue" />} title={format.dateTime(dayPrint(zoneDay(booking.startsAt, zone)), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
      line={t("hours", span)} />
    {booking.place === "in_person" && booking.address && <li className={rowLine}><a href={mapsHref(booking.address)} target="_blank" rel="noreferrer" className={rowBody}>
      <Tile icon={MapPin} tone="orange" /><Lines title={booking.ministry} line={[street, booking.directions].filter(Boolean).join(" · ")} /><Chevron /></a></li>}
    {booking.place === "phone" && <Row lead={<Tile icon={Phone} tone="green" />} title={t("theyCall")} />}
    {booking.place === "video" && (link && booking.join
      ? <li className={rowLine}><a href={booking.join} className={rowBody}><Tile icon={Video} tone="violet" /><Lines title={t("videoCall")} line={t("join")} /><Chevron /></a></li>
      : <Row lead={<Tile icon={Video} tone="violet" />} title={t("videoCall")} />)}
  </Card>;
}
