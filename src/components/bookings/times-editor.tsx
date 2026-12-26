/** Harvest-owned composition: the stock Switch, Input and NativeSelect in soft rows, the shared PhoneDrawer for a day's hours and for days off. Drawn after docs/design/reference/booking (times). */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { PhoneDrawer } from "@/components/phone-drawer";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Card, Row, bookingCard } from "@/components/bookings/row";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { chosenZone, dayPrint } from "@/lib/booking-ui";
import type { BookingOverview, DaysOff, MemberSettings, WeeklyHours } from "@/lib/booking";

const settingsOf = (me: BookingOverview["me"]): MemberSettings => ({ offered: me.offered, timeZone: chosenZone(me.timeZone), hours: me.hours, hideBusy: me.hideBusy,
  videoProvider: me.videoProvider, videoLink: me.videoLink, waitingRoomSeen: me.waitingRoomSeen });

export function TimesEditor({ tenantId, overview, onChanged }: { tenantId: string; overview: BookingOverview; onChanged: (next: BookingOverview) => void }) {
  const t = useTranslations("Booking.times"), request = useRequest(), format = useFormatter(), base = `/api/workspaces/${tenantId}/booking`;
  const [editing, setEditing] = useState<number | null>(null), [ranges, setRanges] = useState<{ from: string; to: string }[]>([]);
  const [adding, setAdding] = useState(false), [off, setOff] = useState({ from: "", to: "", label: "" }), [busy, setBusy] = useState(false);
  const me = overview.me;
  const save = async (change: Partial<MemberSettings>) => {
    setBusy(true);
    const result = await request<BookingOverview>(`${base}/me`, { method: "PUT", body: { ...settingsOf(me), ...change } });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return false; }
    onChanged(result.data);
    return true;
  };
  const withDay = (day: number, value: { from: string; to: string }[]): WeeklyHours => me.hours.map((entry, at) => (at === day ? value : entry));
  const clock = (value: string) => format.dateTime(new Date(`2000-01-01T${value}:00Z`), { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const badRanges = ranges.some((range) => !range.from || !range.to || range.from >= range.to);
  const day = (value: string) => format.dateTime(dayPrint(value), { month: "long", day: "numeric", timeZone: "UTC" });
  const addOff = async () => {
    setBusy(true);
    const result = await request<DaysOff>(`${base}/days-off`, { method: "POST", body: off });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    onChanged({ ...overview, daysOff: [...overview.daysOff, result.data].sort((a, b) => a.from.localeCompare(b.from)) });
    setAdding(false); setOff({ from: "", to: "", label: "" });
  };
  const removeOff = async (id: string) => {
    const result = await request<void>(`${base}/days-off/${id}`, { method: "DELETE" });
    if (!result.ok) { notify.error(result.error); return; }
    onChanged({ ...overview, daysOff: overview.daysOff.filter((row) => row.id !== id) });
  };
  const zones = Intl.supportedValuesOf("timeZone");
  return <div className="space-y-5" data-booking-times="">
    <div className={`${bookingCard} flex min-h-16 items-center justify-between gap-3 px-3.5`}>
      <label htmlFor="booking-offered" className="font-semibold">{t("offered")}</label>
      <Switch id="booking-offered" checked={me.offered} disabled={busy} onCheckedChange={(offered) => void save({ offered })} />
    </div>
    <Card aria-label={t("calendar")}>
      {me.hours.map((entries, index) => {
        const name = t(`days.${index}`);
        return <li key={index} className="flex min-h-16 items-center gap-3 border-b border-[var(--hv-row-line)] px-3.5 py-1.5 last:border-b-0" data-booking-day={index}>
          <span className="min-w-24 font-semibold">{name}</span>
          <button type="button" disabled={!entries.length} onClick={() => { setRanges(entries); setEditing(index); }} aria-label={t("edit", { day: name })}
            className="flex min-h-11 min-w-0 flex-1 flex-col items-end justify-center rounded-md text-end text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:text-muted-foreground">
            {entries.length ? entries.map((range) => <span key={range.from} className="tabular-nums">{t("range", { from: clock(range.from), to: clock(range.to) })}</span>) : <span>{t("notFree")}</span>}
          </button>
          <Switch aria-label={name} checked={entries.length > 0} disabled={busy} onCheckedChange={(on) => void save({ hours: withDay(index, on ? [{ from: "09:00", to: "17:00" }] : []) })} />
        </li>;
      })}
    </Card>
    <section aria-labelledby="booking-days-off" className="space-y-2">
      <h2 id="booking-days-off" className="px-1 text-sm font-bold">{t("daysOff")}</h2>
      <Card>
        {overview.daysOff.map((row) => <Row key={row.id} lead={<AppTile app={{ icon: Ban, tone: "rose" }} />} title={row.from === row.to ? day(row.from) : t("range", { from: day(row.from), to: day(row.to) })} line={row.label || undefined}
          end={<Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("removeDaysOff")} onClick={() => void removeOff(row.id)}><Trash2 aria-hidden="true" /></Button>} />)}
        <li><button type="button" onClick={() => setAdding(true)} data-booking-add-off="" className="flex min-h-14 w-full items-center gap-3 px-3.5 text-start font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50"><Plus aria-hidden="true" className="size-5" />{t("addDaysOff")}</button></li>
      </Card>
    </section>
    <section aria-labelledby="booking-calendar" className="space-y-2">
      <h2 id="booking-calendar" className="px-1 text-sm font-bold">{t("calendar")}</h2>
      <div className={bookingCard}>
        <div className="flex min-h-16 items-center justify-between gap-3 border-b border-[var(--hv-row-line)] px-3.5"><label htmlFor="booking-busy" className="font-semibold">{t("hideBusy")}</label>
          <Switch id="booking-busy" checked={me.hideBusy} disabled={busy} onCheckedChange={(hideBusy) => void save({ hideBusy })} /></div>
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-3.5 py-2"><label htmlFor="booking-zone" className="font-semibold">{t("zone")}</label>
          <NativeSelect id="booking-zone" className="min-h-11 max-w-full" value={chosenZone(me.timeZone)} disabled={busy} onChange={(event) => void save({ timeZone: event.target.value })}>
            {(zones.includes(chosenZone(me.timeZone)) ? zones : [chosenZone(me.timeZone), ...zones]).map((zone) => <NativeSelectOption key={zone} value={zone}>{zone}</NativeSelectOption>)}
          </NativeSelect></div>
      </div>
    </section>

    <PhoneDrawer open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null); }} title={editing === null ? "" : t("edit", { day: t(`days.${editing}`) })}>
      <div className="space-y-3 px-4 pb-4">
        {ranges.map((range, index) => <div key={index} className="flex items-end gap-2">
          {(["from", "to"] as const).map((side) => <Field key={side} className="flex-1"><FieldLabel htmlFor={`range-${side}-${index}`}>{t(side)}</FieldLabel>
            <Input id={`range-${side}-${index}`} type="time" className="min-h-11" value={range[side]} onChange={(event) => setRanges(ranges.map((row, at) => (at === index ? { ...row, [side]: event.target.value } : row)))} /></Field>)}
          <Button type="button" variant="ghost" size="icon" className="size-11 rounded-full" aria-label={t("removeRange")} onClick={() => setRanges(ranges.filter((_, at) => at !== index))}><Trash2 aria-hidden="true" /></Button>
        </div>)}
        {badRanges && <p role="alert" className="text-sm text-destructive">{t("badHours")}</p>}
        {ranges.length < 4 && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setRanges([...ranges, { from: "14:00", to: "17:00" }])}><Plus aria-hidden="true" />{t("addRange")}</Button>}
        <Button type="button" className="h-12 w-full rounded-full" disabled={busy || badRanges} onClick={() => void save({ hours: withDay(editing!, ranges) }).then((ok) => { if (ok) setEditing(null); })}>{t("done")}</Button>
      </div>
    </PhoneDrawer>
    <PhoneDrawer open={adding} onOpenChange={setAdding} title={t("addDaysOff")}>
      <div className="space-y-3 px-4 pb-4">
        <Field><FieldLabel htmlFor="off-from">{t("firstDay")}</FieldLabel><Input id="off-from" type="date" className="min-h-11" value={off.from} onChange={(event) => setOff({ ...off, from: event.target.value, to: off.to && off.to >= event.target.value ? off.to : event.target.value })} /></Field>
        <Field><FieldLabel htmlFor="off-to">{t("lastDay")}</FieldLabel><Input id="off-to" type="date" className="min-h-11" value={off.to} min={off.from || undefined} onChange={(event) => setOff({ ...off, to: event.target.value })} /></Field>
        <Field><FieldLabel htmlFor="off-label">{t("label")}</FieldLabel><Input id="off-label" className="min-h-11" maxLength={80} value={off.label} onChange={(event) => setOff({ ...off, label: event.target.value })} /></Field>
        <Button type="button" className="h-12 w-full rounded-full" disabled={busy || !off.from || !off.to || off.to < off.from} onClick={() => void addOff()} data-booking-save-off="">{t("add")}</Button>
      </div>
    </PhoneDrawer>
  </div>;
}
