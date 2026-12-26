/** Harvest-owned composition: the stock Switch, Input and NativeSelect in soft rows, the shared PhoneDrawer for a day's hours and for days off. Drawn after docs/design/reference/booking (times). */
"use client";
import { useState, type ReactNode } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Ban, CalendarCheck, CalendarDays, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Card, Lines, Row, Tile, bookingCard, rowBody, rowLine } from "@/components/bookings/row";
import { useRequest } from "@/hooks/use-request";
import { useOwnZone } from "@/hooks/use-own-zone";
import { notify } from "@/lib/toast";
import { chosenZone, dayPrint, hourSpan, zoneCity } from "@/lib/booking-ui";
import { cn } from "@/lib/utils";
import type { BookingOverview, DaysOff, MemberSettings, WeeklyHours } from "@/lib/booking";

const settingsOf = (me: BookingOverview["me"]): MemberSettings => ({ offered: me.offered, timeZone: chosenZone(me.timeZone), hours: me.hours, hideBusy: me.hideBusy,
  videoProvider: me.videoProvider, videoLink: me.videoLink, waitingRoomSeen: me.waitingRoomSeen });
const label = "px-1 text-sm font-medium text-muted-foreground";

export function TimesEditor({ tenantId, overview, onChanged, heading, zones }: { /** Made on the server: a browser's own list differs from it, and the two renders must match. */ zones: string[]; tenantId: string; overview: BookingOverview; onChanged: (next: BookingOverview) => void; /** A title on the zone's line, the zone then at the end (computer). */ heading?: ReactNode }) {
  const t = useTranslations("Booking.times"), request = useRequest(), format = useFormatter(), base = `/api/workspaces/${tenantId}/booking`;
  const [editing, setEditing] = useState<number | null>(null), [ranges, setRanges] = useState<{ from: string; to: string }[]>([]);
  const [adding, setAdding] = useState(false), [off, setOff] = useState({ from: "", to: "", label: "" }), [busy, setBusy] = useState(false), [shown, setShown] = useState<DaysOff | null>(null);
  const me = overview.me, own = useOwnZone(me.timeZone), zone = chosenZone(me.timeZone, own);
  const save = async (change: Partial<MemberSettings>) => {
    setBusy(true);
    const result = await request<BookingOverview>(`${base}/me`, { method: "PUT", body: { ...settingsOf(me), ...change } });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return false; }
    onChanged(result.data);
    return true;
  };
  const withDay = (day: number, value: { from: string; to: string }[]): WeeklyHours => me.hours.map((entry, at) => (at === day ? value : entry));
  // Turning on the first day is the member's yes to taking bookings; "Take bookings" below turns it off again.
  const turn = (day: number, on: boolean) => save({ hours: withDay(day, on ? [{ from: "09:00", to: "17:00" }] : []), ...(on && me.hours.every((entry) => !entry.length) ? { offered: true } : {}) });
  const clock = (value: string) => format.dateTime(new Date(`2000-01-01T${value}:00Z`), { hour: "numeric", minute: "2-digit", timeZone: "UTC" });
  const badRanges = ranges.some((range) => !range.from || !range.to || range.from >= range.to);
  const day = (value: string) => format.dateTime(dayPrint(value), { month: "long", day: "numeric", timeZone: "UTC" });
  const span = (row: DaysOff) => (row.from === row.to ? day(row.from) : t("range", { from: day(row.from), to: day(row.to) }));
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
    setShown(null);
  };
  const toggle = (icon: typeof Ban, tone: "blue" | "green", id: string, title: string, line: string | undefined, checked: boolean, change: (on: boolean) => void) =>
    <li className={rowLine}><div className={rowBody}><Tile icon={icon} tone={tone} /><label htmlFor={id} className="min-w-0 flex-1"><Lines title={title} line={line} /></label><Switch id={id} checked={checked} disabled={busy} onCheckedChange={change} /></div></li>;
  return <div className="space-y-5" data-booking-times="">
    <section className="space-y-2" aria-label={t("chooseZone")}>
      <div className={cn("flex items-center gap-3", heading ? "justify-between" : undefined)}>{heading}
        <NativeSelect aria-label={t("chooseZone")} className="h-11 max-w-full border-0 bg-transparent px-1 text-sm font-medium text-muted-foreground shadow-none dark:bg-transparent" value={zone} disabled={busy} onChange={(event) => void save({ timeZone: event.target.value })} data-booking-zone="">
        {(zones.includes(zone) ? zones : [zone, ...zones]).map((id) => <NativeSelectOption key={id} value={id}>{t("zoneTime", { city: zoneCity(id) })}</NativeSelectOption>)}
      </NativeSelect>
      </div>
      <Card>
        {me.hours.map((entries, index) => {
          const name = t(`days.${index}`);
          return <li key={index} className={rowLine} data-booking-day={index}><div className={cn(rowBody, "min-h-[62px] max-[399px]:gap-2 max-[399px]:px-3")}>
            <span className="flex-1 font-semibold">{name}</span>
            <button type="button" disabled={!entries.length} onClick={() => { setRanges(entries); setEditing(index); }} aria-label={t("edit", { day: name })}
              className="flex min-h-11 min-w-0 flex-col items-end justify-center rounded-md text-end text-xs whitespace-nowrap min-[400px]:text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:text-muted-foreground">
              {entries.length ? entries.map((range) => <span key={range.from} className="tabular-nums">{t("range", hourSpan(clock(range.from), clock(range.to)))}</span>) : <span>{t("notFree")}</span>}
            </button>
            <Switch aria-label={name} checked={entries.length > 0} disabled={busy} onCheckedChange={(on) => void turn(index, on)} />
          </div></li>;
        })}
      </Card>
    </section>
    <section aria-labelledby="booking-days-off" className="space-y-2">
      <h2 id="booking-days-off" className={label}>{t("daysOff")}</h2>
      <Card>
        {overview.daysOff.map((row) => <Row key={row.id} lead={<Tile icon={Ban} tone="rose" />} title={span(row)} line={row.label || undefined} onClick={() => setShown(row)} />)}
        <li className={rowLine}><button type="button" onClick={() => setAdding(true)} data-booking-add-off="" className={cn(rowBody, "font-semibold text-primary")}>
          <span aria-hidden="true" className="grid size-[42px] shrink-0 place-items-center rounded-xl bg-primary/10"><Plus className="size-[19px]" /></span>{t("addDaysOff")}</button></li>
      </Card>
    </section>
    <section aria-labelledby="booking-calendar" className="space-y-2">
      <h2 id="booking-calendar" className={label}>{t("calendar")}</h2>
      <ul className={bookingCard}>
        {toggle(CalendarDays, "blue", "booking-busy", t("hideBusy"), t("busyLine"), me.hideBusy, (hideBusy) => void save({ hideBusy }))}
        {toggle(CalendarCheck, "green", "booking-offered", t("offered"), undefined, me.offered, (offered) => void save({ offered }))}
      </ul>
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
        <Button type="button" className="h-[52px] w-full rounded-full" disabled={busy || badRanges} onClick={() => void save({ hours: withDay(editing!, ranges) }).then((ok) => { if (ok) setEditing(null); })}>{t("done")}</Button>
      </div>
    </PhoneDrawer>
    <PhoneDrawer open={shown !== null} onOpenChange={(open) => { if (!open) setShown(null); }} title={shown ? span(shown) : ""}>
      <div className="space-y-3 px-4 pb-4">
        {shown?.label && <p className="text-center text-muted-foreground">{shown.label}</p>}
        <Button type="button" variant="secondary" className="h-[52px] w-full rounded-full text-destructive" onClick={() => void removeOff(shown!.id)}><Trash2 aria-hidden="true" />{t("removeDaysOff")}</Button>
      </div>
    </PhoneDrawer>
    <PhoneDrawer open={adding} onOpenChange={setAdding} title={t("addDaysOff")}>
      <div className="space-y-3 px-4 pb-4">
        <Field><FieldLabel htmlFor="off-from">{t("firstDay")}</FieldLabel><Input id="off-from" type="date" className="min-h-11" value={off.from} onChange={(event) => setOff({ ...off, from: event.target.value, to: off.to && off.to >= event.target.value ? off.to : event.target.value })} /></Field>
        <Field><FieldLabel htmlFor="off-to">{t("lastDay")}</FieldLabel><Input id="off-to" type="date" className="min-h-11" value={off.to} min={off.from || undefined} onChange={(event) => setOff({ ...off, to: event.target.value })} /></Field>
        <Field><FieldLabel htmlFor="off-label">{t("label")}</FieldLabel><Input id="off-label" className="min-h-11" maxLength={80} value={off.label} onChange={(event) => setOff({ ...off, label: event.target.value })} /></Field>
        <Button type="button" className="h-[52px] w-full rounded-full" disabled={busy || !off.from || !off.to || off.to < off.from} onClick={() => void addOff()} data-booking-save-off="">{t("add")}</Button>
      </div>
    </PhoneDrawer>
  </div>;
}
