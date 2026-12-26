/** Harvest-owned composition: "Meet with …" as soft rows (or one button), opening the booking steps. Drawn after docs/design/reference/booking (page). */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarHeart, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BookingFlow } from "@/components/bookings/booking-flow";
import { kindLook } from "@/components/bookings/kind-look";
import { Initials, Tile, bookingCard } from "@/components/bookings/row";
import type { PublicHost } from "@/lib/booking";
import { cn } from "@/lib/utils";

export function BioBooking({ handle, ministry, title, look, hosts, preview = false }: { handle: string; ministry: string; title: string; look: "list" | "button"; hosts: PublicHost[]; preview?: boolean }) {
  const t = useTranslations("Booking.visitor"), format = useFormatter();
  const [open, setOpen] = useState<string | null>(null);
  const first = hosts[0]?.kinds[0];
  // A member who has not given a name is met as the ministry.
  const named = hosts.map((host) => ({ ...host, name: host.name || ministry }));
  const start = (id: string) => { if (!preview) setOpen(id); };
  return <section aria-label={title || t("book")} className="space-y-2.5 text-start" data-bio-booking="">
    {look === "button" && first ? <Button type="button" className="h-12 w-full rounded-full" tabIndex={preview ? -1 : undefined} onClick={() => start(first.id)}><CalendarHeart aria-hidden="true" />{title || t("book")}</Button>
      : named.map((host, index) => <div key={`${host.name}-${index}`} className={bookingCard}>
        <div className="flex items-center gap-3 px-3.5 pt-3.5 pb-2">
          <Initials name={host.name} className="size-14 text-lg" />
          <div className="min-w-0"><h3 className="truncate text-[17.5px] font-semibold tracking-tight">{hosts.length === 1 && title ? title : t("meetWith", { name: host.name })}</h3>
            {host.nextFree && <p className="text-sm text-muted-foreground">{t("nextFree", { day: format.dateTime(new Date(host.nextFree), { weekday: "long", month: "long", day: "numeric", timeZone: host.timeZone }) })}</p>}</div>
        </div>
        <ul>{host.kinds.map((kind) => <li key={kind.id} className="border-t border-[var(--hv-row-line)]">
          <button type="button" tabIndex={preview ? -1 : undefined} onClick={() => start(kind.id)} data-bio-kind={kind.id} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
            <Tile {...kindLook[kind.place]} /><span className={cn("min-w-0 flex-1")}><span className="block truncate font-semibold">{kind.name}</span><span className="block text-sm text-muted-foreground">{t(`kindLine.${kind.place}`, { minutes: kind.minutes })}</span></span>
            <ChevronRight aria-hidden="true" className="size-[19px] shrink-0 text-muted-foreground rtl:rotate-180" />
          </button></li>)}</ul>
      </div>)}
    {open && <BookingFlow handle={handle} ministry={ministry} kindId={open} onClose={() => setOpen(null)} />}
  </section>;
}
