/** Harvest-owned composition: the successBooked drawing of the shared illustration system over the booking's rows. Drawn after docs/design/reference/booking (done, vdone). */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Illustration } from "@/components/illustration/illustration";
import { VisitorWhen } from "@/components/bookings/visitor-when";
import { notify } from "@/lib/toast";
import { dayPrint, zoneDay } from "@/lib/booking-ui";
import { useFormatter } from "next-intl";
import type { VisitorBooking } from "@/lib/booking";

export function BookingDone({ booking, zone }: { booking: VisitorBooking; zone: string }) {
  const t = useTranslations("Booking.visitor"), format = useFormatter(), [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(new URL(booking.manage, window.location.href).toString()).then(() => { setCopied(true); notify.success(t("linkCopied")); }, () => undefined);
  return <div className="mx-auto flex w-full max-w-md flex-col items-center gap-4 text-center" data-booking-done="">
    <Illustration name="successBooked" size="lg" />
    <h2 className="text-2xl font-semibold tracking-tight">{t("seeYou", { day: format.dateTime(dayPrint(zoneDay(booking.startsAt, zone)), { month: "long", day: "numeric", timeZone: "UTC" }) })}</h2>
    {booking.emailed && <p className="text-muted-foreground" data-booking-emailed="">{t("sent", { email: booking.email })}</p>}
    <div className="w-full"><VisitorWhen booking={booking} zone={zone} link /></div>
    <Button asChild data-accent-action="" className="h-[52px] w-full rounded-full text-base font-semibold"><a href={booking.calendarFile} download>{t("addCalendar")}</a></Button>
    <Button asChild variant="secondary" className="-mt-2 h-[52px] w-full rounded-full text-base font-semibold bg-foreground/[0.07] hover:bg-foreground/10"><Link href={booking.manage} prefetch={false}>{t("moveCancel")}</Link></Button>
    <Button type="button" variant="ghost" className="min-h-11 rounded-full" onClick={() => void copy()} data-booking-copy=""><Copy aria-hidden="true" />{copied ? t("linkCopied") : t("copyLink")}</Button>
  </div>;
}
