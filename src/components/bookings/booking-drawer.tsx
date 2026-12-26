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
import { SlotPicker } from "@/components/bookings/slot-picker";
import { Card, Chevron, Initials, Row, Tile, rowBody, rowLine } from "@/components/bookings/row";
import { useRequest } from "@/hooks/use-request";
import { useOwnZone } from "@/hooks/use-own-zone";
import { notify } from "@/lib/toast";
import { dayPrint, hourSpan, monthStart, zoneDay } from "@/lib/booking-ui";
import { cn } from "@/lib/utils";
import type { PublicSlots, TeamBookingDetail } from "@/lib/booking";

export function BookingDrawer({ tenantId, id, onClose, onChanged, mail }: { mail: boolean; tenantId: string; id: string | null; onClose: () => void; onChanged: () => void }) {
  const t = useTranslations("Booking.detail"), b = useTranslations("Booking"), request = useRequest(), format = useFormatter(), base = `/api/workspaces/${tenantId}/booking/bookings`;
  const [detail, setDetail] = useState<TeamBookingDetail | null>(null), [moving, setMoving] = useState(false), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const zone = useOwnZone();
  const [month, setMonth] = useState(""), [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [slots, setSlots] = useState<string[] | null>(null), [slotsLost, setSlotsLost] = useState(false), [asked, setAsked] = useState(0);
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
      if (current) { setSlots(result.ok ? result.data.slots : null); setSlotsLost(!result.ok); }
    });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, id, month, busy, asked]);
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
  const clock = (at: Date) => format.dateTime(at, { hour: "numeric", minute: "2-digit", timeZone: zone });
  // Said before moving or cancelling: whether the person hears of it from Harvest.
  const told = detail ? t(mail ? "cancelBody" : "cancelBodyOff", { name: detail.name.trim().split(/\s+/)[0] }) : "";
  return <>
    <PhoneDrawer open={id !== null} onOpenChange={(open) => { if (!open) close(); }} title={moving ? t("moveTitle") : <span className="sr-only">{detail?.name ?? t("title")}</span>} data-booking-drawer="">
      {!detail ? <div className="space-y-3 px-4 pb-4" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-32" /></div>
        : moving ? <div className="space-y-4 px-4 pb-4">
          <SlotPicker slots={slots ?? []} loading={slots === null && !slotsLost} failed={slotsLost} onRetry={() => { setSlotsLost(false); setSlots(null); setAsked((value) => value + 1); }} zone={zone} month={month} onMonth={(next) => { setSlots(null); setSlotsLost(false); setMonth(next); setDay(null); setStart(null); }}
            day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={setStart} />
          <Button type="button" className="h-[52px] w-full rounded-full text-base" disabled={!start || busy} onClick={() => void move()} data-booking-move-save="">{t("save")}</Button>
          <p className="text-center text-sm text-muted-foreground" data-booking-told="">{told}</p>
        </div> : <div className="space-y-4 px-4 pb-4">
          <div className="flex flex-col items-center text-center"><Initials name={detail.name} className="mb-2.5 size-[72px] text-2xl" /><p aria-hidden="true" className="text-[21px] font-semibold tracking-tight">{detail.name}</p>
            <p className="text-muted-foreground">{detail.place === "in_person" ? b("rowLine", { time: detail.kind, kind: b("atPlace") }) : detail.kind}</p></div>
          {detail.needsHost && <p role="alert" className="rounded-2xl bg-muted p-3 text-sm">{t("needsHost")}</p>}
          {detail.note && <div className="rounded-2xl bg-muted p-4" data-booking-note=""><p className="text-sm text-muted-foreground">{t("about")}</p><p className="whitespace-pre-line break-words">{detail.note}</p></div>}
          <Card className="border shadow-none!">
            <Row lead={<Tile icon={CalendarDays} tone="blue" />} title={format.dateTime(dayPrint(zoneDay(detail.startsAt, zone)), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}
              line={t("hours", hourSpan(clock(when!), clock(new Date(detail.endsAt))))} />
            {detail.contactId && <li className={rowLine}><Link href={`/workspaces/${tenantId}/crm/people/${detail.contactId}`} prefetch={false} className={cn(rowBody, "font-semibold")}><Tile icon={UserRound} tone="green" /><span className="flex-1">{t("openPerson")}</span><Chevron /></Link></li>}
            {detail.email && <li className={rowLine}><a href={`mailto:${detail.email}`} className={cn(rowBody, "font-semibold")}><Tile icon={Mail} tone="orange" /><span className="min-w-0 flex-1 truncate">{detail.email}</span><Chevron /></a></li>}
            {detail.phone && <li className={rowLine}><a href={`tel:${detail.phone}`} className={cn(rowBody, "font-semibold")}><Tile icon={Phone} tone="green" /><span className="flex-1">{detail.phone}</span><Chevron /></a></li>}
          </Card>
          {detail.canChange && <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" className="h-[52px] rounded-full text-base" onClick={() => setMoving(true)} data-booking-move="">{t("move")}</Button>
            <Button type="button" variant="secondary" className="h-[52px] rounded-full text-base text-destructive" onClick={() => setAsking(true)} data-booking-cancel="">{t("cancel")}</Button>
          </div>}
        </div>}
    </PhoneDrawer>
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("cancelQuestion")} description={told} cancelLabel={t("keep")} confirmLabel={t("cancelConfirm")} onConfirm={cancel} />
  </>;
}
