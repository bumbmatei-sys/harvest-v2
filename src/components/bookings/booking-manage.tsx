/** Harvest-owned composition: the booking's rows, the SlotPicker and ConfirmDialog. Drawn after docs/design/reference/booking (change). */
"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { VisitorWhen } from "@/components/bookings/visitor-when";
import { Initials } from "@/components/bookings/row";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { monthStart, zoneDay } from "@/lib/booking-ui";
import { useOwnZone } from "@/hooks/use-own-zone";
import type { ManageView, PublicSlots } from "@/lib/booking";
import { goUp } from "@/lib/go-up";

export function BookingManage({ token, view, moved = false }: { token: string; view: ManageView | null; /** Just moved here by its new link. */ moved?: boolean }) {
  const t = useTranslations("Booking.visitor"), router = useRouter(), base = `/api/public/booking/${token}`;
  // The browser's zone is unknown while the server draws the page.
  const zone = useOwnZone(view?.timeZone), [moving, setMoving] = useState(false), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => monthStart(zoneDay(view ? Date.parse(view.startsAt) : 0, view?.timeZone ?? "UTC"))), [slots, setSlots] = useState<string[] | null>(null), [round, setRound] = useState(0), [slotsLost, setSlotsLost] = useState(false);
  const [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [note, setNote] = useState<"taken" | "problem" | "moved" | null>(moved ? "moved" : null);
  useEffect(() => {
    if (!moving) return;
    let current = true;
    void fetch(`${base}/slots?${new URLSearchParams({ from: month, days: "31", timeZone: zone })}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<PublicSlots> : null)
      .catch(() => null).then((found) => { if (current) { setSlots(found?.slots ?? null); setSlotsLost(!found); } });
    return () => { current = false; };
  }, [moving, base, month, zone, round]);
  if (!view) return <h1 className="pt-24 text-center text-xl font-semibold" data-booking-unavailable="">{t("notAvailable")}</h1>;
  const move = async () => {
    if (!start) return;
    setBusy(true); setNote(null);
    const response = await fetch(`${base}/move`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ startsAt: start }) }).catch(() => null);
    const result = response?.ok ? await response.json() as { booking?: { manage: string }; outcome?: "taken" } : null;
    setBusy(false);
    if (!result) { setNote("problem"); return; }
    if (!result.booking) { setNote("taken"); setStart(null); setSlots(null); setRound((value) => value + 1); return; }
    // Moving gives a new link; the old one stops.
    setMoving(false); router.replace(`${result.booking.manage}?moved=1`);
  };
  const cancel = async () => {
    const response = await fetch(`${base}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    setAsking(false);
    if (!response?.ok) { setNote("problem"); return; }
    router.refresh();
  };
  return <div data-booking-manage={view.state} data-accent-action="">
    <PhoneDetailHeader strong title={t("booking")} backLabel={t("back")} onBack={() => goUp(router, `/@${view.handle}`)} />
    <div className="min-h-[calc(100dvh-4.5rem)] space-y-5 rounded-t-[26px] bg-background p-4 text-center">
    <Initials name={view.hostName || view.ministry} className="mx-auto size-[72px] text-2xl" />
    <div><h1 className="text-[23px] font-semibold tracking-tight">{t("manageTitle", { name: (view.hostName || view.ministry).split(/\s+/)[0] })}</h1><p className="text-muted-foreground">{t("manageLine", { kind: view.kind, minutes: view.minutes })}</p></div>
    {view.state === "cancelled" && <p role="status" className="rounded-2xl bg-muted p-3">{t("cancelled")}</p>}
    {note && <p role="status" className="rounded-2xl bg-muted p-3 text-sm">{t(note === "moved" ? "moved" : note)}</p>}
    <VisitorWhen booking={view} zone={zone} link={view.state === "booked"} />
    {view.state === "booked" && (moving ? <div className="space-y-4 text-start">
      <SlotPicker slots={slots ?? []} loading={slots === null && !slotsLost} failed={slotsLost} onRetry={() => { setSlotsLost(false); setSlots(null); setRound((value) => value + 1); }} zone={zone} month={month} onMonth={(next) => { setSlots(null); setSlotsLost(false); setMonth(next); setDay(null); setStart(null); }} day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={setStart} />
      <Button type="button" className="h-[52px] w-full rounded-full text-base font-semibold" disabled={!start || busy} onClick={() => void move()} data-booking-move-save="">{t("saveTime")}</Button>
    </div> : <div className="space-y-2">
      <Button type="button" className="h-[52px] w-full rounded-full text-base font-semibold" onClick={() => { setNote(null); setMoving(true); }} data-booking-another="">{t("another")}</Button>
      <Button type="button" variant="secondary" className="h-[52px] w-full rounded-full text-base font-semibold text-destructive bg-foreground/[0.07] hover:bg-foreground/10" onClick={() => setAsking(true)} data-booking-cancel="">{t("cancelMeeting")}</Button>
    </div>)}
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("cancelQuestion")} description={view.ministry} cancelLabel={t("keep")} confirmLabel={t("cancelMeeting")} onConfirm={cancel} />
    </div>
  </div>;
}
