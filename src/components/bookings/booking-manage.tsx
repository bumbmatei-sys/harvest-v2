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
import { monthStart, ownZone, zoneDay } from "@/lib/booking-ui";
import type { ManageView, PublicSlots } from "@/lib/booking";

export function BookingManage({ token, view, moved = false }: { token: string; view: ManageView | null; /** Just moved here by its new link. */ moved?: boolean }) {
  const t = useTranslations("Booking.visitor"), router = useRouter(), base = `/api/public/booking/${token}`;
  // The browser's zone is unknown while the server draws the page.
  const [zone, setZone] = useState(view?.timeZone ?? "UTC"), [moving, setMoving] = useState(false), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => monthStart(zoneDay(view ? Date.parse(view.startsAt) : 0, view?.timeZone ?? "UTC"))), [slots, setSlots] = useState<string[] | null>(null), [round, setRound] = useState(0);
  const [day, setDay] = useState<string | null>(null), [start, setStart] = useState<string | null>(null), [note, setNote] = useState<"taken" | "problem" | "moved" | null>(moved ? "moved" : null);
  useEffect(() => { const timer = setTimeout(() => setZone(ownZone()), 0); return () => clearTimeout(timer); }, []);
  useEffect(() => {
    if (!moving) return;
    let current = true;
    void fetch(`${base}/slots?${new URLSearchParams({ from: month, days: "31", timeZone: zone })}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<PublicSlots> : null)
      .catch(() => null).then((found) => { if (current) setSlots(found?.slots ?? []); });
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
  return <div className="space-y-5 py-4 text-center" data-booking-manage={view.state}>
    <Initials name={view.hostName || view.ministry} className="mx-auto size-16 text-lg" />
    <div><h1 className="text-2xl font-semibold tracking-tight">{t("manageTitle", { name: view.hostName || view.ministry })}</h1><p className="text-muted-foreground">{t("manageLine", { kind: view.kind, minutes: view.minutes })}</p></div>
    {view.state === "cancelled" && <p role="status" className="rounded-2xl bg-muted p-3">{t("cancelled")}</p>}
    {note && <p role="status" className="rounded-2xl bg-muted p-3 text-sm">{t(note === "moved" ? "moved" : note)}</p>}
    <VisitorWhen booking={view} zone={zone} link={view.state === "booked"} />
    {view.state === "booked" && (moving ? <div className="space-y-4 text-start">
      <SlotPicker slots={slots ?? []} loading={slots === null} zone={zone} month={month} onMonth={(next) => { setSlots(null); setMonth(next); setDay(null); setStart(null); }} day={day} onDay={(next) => { setDay(next); setStart(null); }} value={start} onPick={setStart} />
      <Button type="button" className="h-12 w-full rounded-full" disabled={!start || busy} onClick={() => void move()} data-booking-move-save="">{t("saveTime")}</Button>
    </div> : <div className="space-y-2">
      <Button type="button" className="h-12 w-full rounded-full" onClick={() => { setNote(null); setMoving(true); }} data-booking-another="">{t("another")}</Button>
      <Button type="button" variant="secondary" className="h-12 w-full rounded-full text-destructive" onClick={() => setAsking(true)} data-booking-cancel="">{t("cancelMeeting")}</Button>
    </div>)}
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("cancelQuestion")} description={view.ministry} cancelLabel={t("keep")} confirmLabel={t("cancelMeeting")} onConfirm={cancel} />
  </div>;
}
