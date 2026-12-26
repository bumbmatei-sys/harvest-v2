/** Harvest-owned composition: chips as radio groups, the stock Input, Switch and NativeSelect, and the SlotPicker as "what people see" from 1280px. Drawn after docs/design/reference/booking (kind, vkind, dkind). */
"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link2, Video } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { bookingCard } from "@/components/bookings/row";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { chosenZone, monthStart, ownZone, zoneDay } from "@/lib/booking-ui";
import { bookingBreaks, bookingDurations, bookingNotice, bookingPlaces, videoProviders, type BookingKind, type BookingOverview, type KindInput, type VideoProvider } from "@/lib/booking";
import { freeSlots } from "@/server/booking/slots";
import { cn } from "@/lib/utils";

const blank: KindInput = { name: "", minutes: 30, place: "in_person", address: "", directions: "", breakMinutes: 15, noticeHours: 24, maxPerDay: 4, emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true };
const inputOf = ({ name, minutes, place, address, directions, breakMinutes, noticeHours, maxPerDay, emailBooked, emailDayBefore, emailHourBefore, active }: BookingKind): KindInput =>
  ({ name, minutes, place, address, directions, breakMinutes, noticeHours, maxPerDay, emailBooked, emailDayBefore, emailHourBefore, active });
const secure = (link: string) => { try { return new URL(link).protocol === "https:"; } catch { return false; } };

function Choice<T extends string | number>({ label, value, options, onChange, name }: { label: string; value: T; options: { id: T; text: string }[]; onChange: (next: T) => void; name: string }) {
  return <fieldset className="space-y-2"><legend className="px-1 text-sm font-medium">{label}</legend>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2" data-choice={name}>{options.map((option) => <Button key={option.id} type="button" role="radio" aria-checked={value === option.id}
      variant={value === option.id ? "default" : "outline"} className="min-h-11 rounded-full px-5" onClick={() => onChange(option.id)}>{option.text}</Button>)}</div>
  </fieldset>;
}

export function KindEditor({ tenantId, kind, overview }: { tenantId: string; kind: BookingKind | null; overview: BookingOverview }) {
  const t = useTranslations("Booking.kind"), request = useRequest(), router = useRouter(), back = `/workspaces/${tenantId}/bookings`;
  const api = `/api/workspaces/${tenantId}/booking`, me = overview.me;
  const [form, setForm] = useState<KindInput>(kind ? inputOf(kind) : blank), [provider, setProvider] = useState<VideoProvider>(me.videoProvider ?? "zoom"), [link, setLink] = useState(me.videoLink ?? "");
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false), [asking, setAsking] = useState(false);
  const set = <K extends keyof KindInput>(key: K, value: KindInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  // The meeting link is the member's own, one for every video meeting.
  const own = !kind || kind.hostUserId === me.userId, video = form.place === "video" && own;
  const badName = !form.name.trim(), badLink = video && !secure(link);
  const save = async () => {
    setTried(true);
    if (badName || badLink) return;
    setBusy(true);
    if (video && (link !== (me.videoLink ?? "") || provider !== me.videoProvider)) {
      const saved = await request(`${api}/me`, { method: "PUT", body: { offered: me.offered, timeZone: chosenZone(me.timeZone), hours: me.hours, hideBusy: me.hideBusy, videoProvider: provider, videoLink: link, waitingRoomSeen: true } });
      if (!saved.ok) { setBusy(false); notify.error(saved.error); return; }
    }
    const body = { ...form, address: form.place === "in_person" ? form.address : "", directions: form.place === "in_person" ? form.directions : "" };
    const result = await request<BookingKind>(kind ? `${api}/kinds/${kind.id}` : `${api}/kinds`, { method: kind ? "PATCH" : "POST", body });
    setBusy(false);
    if (!result.ok) { notify.error(result.error); return; }
    notify.success(t("saved")); router.push(`${back}?tab=meetings`); router.refresh();
  };
  const remove = async () => {
    const result = await request(`${api}/kinds/${kind!.id}`, { method: "DELETE" });
    if (!result.ok) { notify.error(result.error); return; }
    notify.success(t("deleted")); router.push(`${back}?tab=meetings`); router.refresh();
  };

  // What people see: the member's own hours and days off, without what is already taken.
  const zone = ownZone();
  const [month, setMonth] = useState(() => monthStart(zoneDay(Date.now(), zone))), [day, setDay] = useState<string | null>(null), [pick, setPick] = useState<string | null>(null);
  const slots = useMemo(() => freeSlots({ timeZone: chosenZone(me.timeZone), hours: me.hours, daysOff: overview.daysOff, busy: [] },
    { id: "preview", minutes: form.minutes, breakMinutes: form.breakMinutes, noticeHours: form.noticeHours, maxPerDay: form.maxPerDay }, month, 31, zone), [me, overview.daysOff, form, month, zone]);
  const title = kind ? kind.name : t("newTitle");
  const rule = (key: "breakMinutes" | "noticeHours" | "maxPerDay", label: string, options: readonly number[], text: (n: number) => string) =>
    <div className="flex min-h-16 items-center justify-between gap-3 border-b border-[var(--hv-row-line)] px-3.5 last:border-b-0"><label htmlFor={`rule-${key}`} className="font-semibold">{label}</label>
      <NativeSelect id={`rule-${key}`} className="min-h-11" value={String(form[key])} onChange={(event) => set(key, Number(event.target.value) as never)}>
        {options.map((n) => <NativeSelectOption key={n} value={String(n)}>{text(n)}</NativeSelectOption>)}</NativeSelect></div>;
  const toggle = (key: "emailBooked" | "emailDayBefore" | "emailHourBefore" | "active", label: string) =>
    <div className="flex min-h-16 items-center justify-between gap-3 border-b border-[var(--hv-row-line)] px-3.5 last:border-b-0"><label htmlFor={`toggle-${key}`} className="font-semibold">{label}</label>
      <Switch id={`toggle-${key}`} checked={form[key]} onCheckedChange={(on) => set(key, on)} /></div>;

  return <div className="min-w-0 space-y-4" data-booking-editor="">
    <div className="lg:hidden"><PhoneDetailHeader title={title} backLabel={t("backTitle")} onBack={() => router.push(`${back}?tab=meetings`)} /></div>
    <div className="flex items-center justify-between gap-3 max-lg:sr-only">
      <div className="min-w-0"><Link href={back} prefetch={false} className="text-sm text-muted-foreground underline-offset-4 hover:underline">{t("backTitle")}</Link><h1 className="truncate text-page-title font-semibold tracking-tight">{title}</h1></div>
      <Button type="button" className="rounded-full max-lg:hidden" disabled={busy} onClick={() => void save()}>{t(kind ? "save" : "create")}</Button>
    </div>
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Field data-invalid={tried && badName || undefined}><FieldLabel htmlFor="kind-name">{t("name")}</FieldLabel>
            <Input id="kind-name" className="min-h-12" value={form.name} maxLength={80} aria-invalid={tried && badName || undefined} onChange={(event) => set("name", event.target.value)} />
            {tried && badName && <FieldError>{t("nameProblem")}</FieldError>}</Field>
          <Choice name="length" label={t("length")} value={form.minutes} options={bookingDurations.map((n) => ({ id: n, text: t("minutes", { n }) }))} onChange={(n) => set("minutes", n)} />
          <section aria-label={t("rules")} className="space-y-2"><h2 className="px-1 text-sm font-medium">{t("rules")}</h2><div className={bookingCard}>
            {rule("breakMinutes", t("break"), bookingBreaks, (n) => (n ? t("min", { n }) : t("none")))}
            {rule("noticeHours", t("notice"), bookingNotice, (n) => t("hoursBefore", { n }))}
            {rule("maxPerDay", t("maxPerDay"), Array.from({ length: 12 }, (_, i) => i + 1), String)}
          </div></section>
        </div>
        <div className="space-y-5">
          <Choice name="where" label={t("where")} value={form.place} options={bookingPlaces.map((place) => ({ id: place, text: t(place === "in_person" ? "inPerson" : place === "phone" ? "phone" : "video") }))} onChange={(place) => set("place", place)} />
          {form.place === "in_person" && <>
            <Field><FieldLabel htmlFor="kind-address">{t("address")}</FieldLabel><Input id="kind-address" className="min-h-12" value={form.address} maxLength={200} onChange={(event) => set("address", event.target.value)} /></Field>
            <Field><FieldLabel htmlFor="kind-directions">{t("directions")}</FieldLabel><Input id="kind-directions" className="min-h-12" value={form.directions} maxLength={500} onChange={(event) => set("directions", event.target.value)} /></Field>
          </>}
          {form.place === "phone" && <p className="px-1 text-sm text-muted-foreground">{t("phoneNote")}</p>}
          {video && <>
            <div role="radiogroup" aria-label={t("video")} className="grid grid-cols-3 gap-2" data-choice="provider">{videoProviders.map((id) => <button key={id} type="button" role="radio" aria-checked={provider === id} onClick={() => setProvider(id)}
              className={cn("flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-2xl border bg-card text-sm font-medium shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", provider === id && "border-primary ring-1 ring-primary")}>
              {id === "other" ? <Link2 aria-hidden="true" className="size-5" /> : <Video aria-hidden="true" className="size-5" />}{t(id)}</button>)}</div>
            <Field data-invalid={tried && badLink || undefined}><FieldLabel htmlFor="kind-link">{t("link")}</FieldLabel>
              <Input id="kind-link" type="url" inputMode="url" dir="ltr" className="min-h-12" value={link} maxLength={500} aria-invalid={tried && badLink || undefined} onChange={(event) => setLink(event.target.value)} />
              {tried && badLink && <FieldError>{t("linkProblem")}</FieldError>}</Field>
            <p className="px-1 text-sm text-muted-foreground">{t("linkNote")}</p>
            {!me.waitingRoomSeen && <p className="rounded-2xl bg-muted p-3 text-sm" data-waiting-room="">{t("waitingRoom")}</p>}
          </>}
          <section aria-label={t("emails")} className="space-y-2"><h2 className="px-1 text-sm font-medium">{t("emails")}</h2><div className={bookingCard}>
            {toggle("emailBooked", t("emailBooked"))}{toggle("emailDayBefore", t("emailDayBefore"))}{toggle("emailHourBefore", t("emailHourBefore"))}
          </div></section>
          <div className={bookingCard}>{toggle("active", t("active"))}</div>
        </div>
      </div>
      <aside className="hidden xl:block" aria-label={t("preview")}>
        <div className="rounded-3xl bg-muted p-4"><SlotPicker slots={slots} zone={zone} month={month} onMonth={(next) => { setMonth(next); setDay(null); setPick(null); }} day={day} onDay={(next) => { setDay(next); setPick(null); }} value={pick} onPick={setPick} /></div>
      </aside>
    </div>
    <div className="space-y-3">
      <Button type="button" className="h-12 w-full rounded-full lg:hidden" disabled={busy} onClick={() => void save()} data-booking-save="">{t(kind ? "save" : "create")}</Button>
      {kind && <Button type="button" variant="ghost" className="min-h-11 rounded-full text-destructive" onClick={() => setAsking(true)}>{t("delete")}</Button>}
    </div>
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("deleteQuestion")} description={t("deleteBody")} cancelLabel={t("cancel")} confirmLabel={t("delete")} onConfirm={remove} />
  </div>;
}
