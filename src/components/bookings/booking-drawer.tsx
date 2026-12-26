/** Harvest-owned composition: the shared PhoneDrawer (a dialog from 1024px), ConfirmDialog and the booking SlotPicker. Drawn after docs/design/reference/booking (one). */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, Mail, Phone, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PhoneDrawer } from "@/components/phone-drawer";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { AppTile } from "@/components/phone-nav/app-dock";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { Card, Initials, Row } from "@/components/bookings/row";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { dayPrint, monthStart, ownZone, zoneDay } from "@/lib/booking-ui";
import type { PublicSlots, TeamBookingDetail } from "@/lib/booking";

export function BookingDrawer({ tenantId, id, onClose, onChanged }: { tenantId: string; id: string | null; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations("Booking.detail"), request = useRequest(), format = useFormatter(), base = `/api/workspaces/${tenantId}/booking/bookings`;
  const [detail, setDetail] = useState<TeamBookingDetail | null>(null), [moving, setMoving] = useState(false), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const zone = ownZone();
  const [month, setMonth] = useState(""), [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [slots, setSlots] = useState<string[] | null>(null);
  const close = () => { setDetail(null); setMoving(false); setStart(null); setDay(null); setSlots(null); onClose(); };
  useEffect(() => {
    if (!id) return;
    let current = true;
    void request<TeamBookingDetail>(`${base}/${id}`, { method: "GET" }).then((result) => {
      if (!current) return;
      if (result.ok) { setDetail(result.data); setMonth(monthStart(zoneDay(Math.max(Date.now(), Date.parse(result.data.startsAt)), zone))); }
      else { notify.error(result.error); onClose(); }
    });
    return () => { current = false; };
    // The id is what opens the drawer; the rest is stable for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!moving || !id || !month) return;
    let current = true;
    void request<PublicSlots>(`${base}/${id}/slots?${new URLSearchParams({ from: month, days: "31", timeZone: zone })}`, { method: "GET" }).then((result) => {
      if (current) setSlots(result.ok ? result.data.slots : []);
    });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, id, month, busy]);
  const move = async () => {
    if (!start || !id) return;
    setBusy(true);
    const result = await request<TeamBookingDetail | { outcome: "taken" }>(`${base}/${id}/move`, { method: "POST", body: { startsAt: start } });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    if ("outcome" in result.data) { notify.error(t("taken")); setStart(null); return; }
    notify.success(t("moved")); onChanged(); close();
  };
  const cancel = async () => {
    const result = await request<TeamBookingDetail>(`${base}/${id}/cancel`, { method: "POST" });
    if (!result.ok) { notify.error(result.error); return; }
    setAsking(false); notify.success(t("cancelled")); onChanged(); close();
  };
  const when = detail && new Date(detail.startsAt);
  return <>
    <PhoneDrawer open={id !== null} onOpenChange={(open) => { if (!open) close(); }} title={moving ? t("moveTitle") : detail?.name ?? t("title")} data-booking-drawer="">
      {!detail ? <div className="space-y-3 px-4 pb-4" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-32" /></div>
        : moving ? <div className="space-y-4 px-4 pb-4">
          <SlotPicker slots={slots ?? []} loading={slots === null} zone={zone} month={month} onMonth={(next) => { setSlots(null); setMonth(next); setDay(null); setStart(null); }}
            day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={setStart} />
          <Button type="button" className="h-12 w-full rounded-full" disabled={!start || busy} onClick={() => void move()} data-booking-move-save="">{t("save")}</Button>
        </div> : <div className="space-y-4 px-4 pb-4">
          <div className="flex flex-col items-center gap-2 text-center"><Initials name={detail.name} className="size-16 text-lg" /><p className="text-muted-foreground">{detail.kind}</p></div>
          {detail.needsHost && <p role="alert" className="rounded-2xl bg-muted p-3 text-sm">{t("needsHost")}</p>}
          {detail.note && <div className="rounded-2xl bg-muted p-4" data-booking-note=""><p className="text-sm text-muted-foreground">{t("about")}</p><p className="whitespace-pre-line break-words">{detail.note}</p></div>}
          <Card>
            <Row lead={<AppTile app={{ icon: CalendarDays, tone: "blue" }} />} title={format.dateTime(dayPrint(zoneDay(detail.startsAt, zone)), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
              line={`${format.dateTime(when!, { hour: "numeric", minute: "2-digit", timeZone: zone })} – ${format.dateTime(new Date(detail.endsAt), { hour: "numeric", minute: "2-digit", timeZone: zone })}`} />
            {detail.contactId && <li className="border-b border-[var(--hv-row-line)] last:border-b-0"><Link href={`/workspaces/${tenantId}/crm/people/${detail.contactId}`} prefetch={false} className="flex min-h-16 items-center gap-3 px-3.5 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><AppTile app={{ icon: UserRound, tone: "green" }} />{t("openPerson")}</Link></li>}
            {detail.email && <li className="border-b border-[var(--hv-row-line)] last:border-b-0"><a href={`mailto:${detail.email}`} className="flex min-h-16 items-center gap-3 px-3.5 font-semibold break-all outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><AppTile app={{ icon: Mail, tone: "gold" }} />{detail.email}</a></li>}
            {detail.phone && <li className="border-b border-[var(--hv-row-line)] last:border-b-0"><a href={`tel:${detail.phone}`} className="flex min-h-16 items-center gap-3 px-3.5 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><AppTile app={{ icon: Phone, tone: "green" }} />{detail.phone}</a></li>}
          </Card>
          {detail.canChange && <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" className="h-12 rounded-full" onClick={() => setMoving(true)} data-booking-move="">{t("move")}</Button>
            <Button type="button" variant="secondary" className="h-12 rounded-full text-destructive" onClick={() => setAsking(true)} data-booking-cancel="">{t("cancel")}</Button>
          </div>}
        </div>}
    </PhoneDrawer>
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("cancelQuestion")} description={t("cancelBody")} cancelLabel={t("keep")} confirmLabel={t("cancelConfirm")} onConfirm={cancel} />
  </>;
}
