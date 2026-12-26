/** Harvest-owned composition: chips as radio groups, the stock Input, Switch and NativeSelect, and the SlotPicker as "what people see" from 1280px. Drawn after docs/design/reference/booking (kind, vkind, dkind). */
"use client";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, CalendarCheck, CalendarDays, Check, Clock, List, Mail, MapPin } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Switch } from "@/components/ui/switch";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { SlotPicker } from "@/components/bookings/slot-picker";
import { Chevron, Tile, bookingCard, rowBody, rowLine } from "@/components/bookings/row";
import { VideoLogo } from "@/components/bookings/video-logo";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { useOwnZone } from "@/hooks/use-own-zone";
import { notify } from "@/lib/toast";
import { chosenZone, monthStart, videoProviderOf, zoneDay } from "@/lib/booking-ui";
import { bookingBreaks, bookingDurations, bookingNotice, bookingPlaces, videoProviders, type BookingKind, type BookingOverview, type KindInput, type VideoProvider } from "@/lib/booking";
import { freeSlots } from "@/server/booking/slots";
import { cn } from "@/lib/utils";

const blank: KindInput = { name: "", minutes: 30, place: "in_person", address: "", directions: "", breakMinutes: 15, noticeHours: 24, maxPerDay: 4, emailBooked: true, emailDayBefore: true, emailHourBefore: true, active: true };
const inputOf = ({ name, minutes, place, address, directions, breakMinutes, noticeHours, maxPerDay, emailBooked, emailDayBefore, emailHourBefore, active }: BookingKind): KindInput =>
  ({ name, minutes, place, address, directions, breakMinutes, noticeHours, maxPerDay, emailBooked, emailDayBefore, emailHourBefore, active });
const secure = (link: string) => { try { return new URL(link).protocol === "https:"; } catch { return false; } };

// The drawn field and chip: white, soft shadow, no border.
const field = "h-[52px] rounded-2xl border-0 bg-card px-4 text-base shadow-soft dark:bg-card md:text-base";
const chip = "h-11 rounded-full px-[18px] shadow-soft lg:px-3.5";
const heading = "px-1 text-[15px] font-medium";
const label = "px-1 text-sm font-medium text-muted-foreground";

function Choice<T extends string | number>({ label, value, options, onChange, name }: { label: string; value: T; options: { id: T; text: string }[]; onChange: (next: T) => void; name: string }) {
  return <fieldset className="space-y-2"><legend className={cn(heading, "mb-2")}>{label}</legend>
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2 lg:gap-1.5" data-choice={name}>{options.map((option) => <Button key={option.id} type="button" role="radio" aria-checked={value === option.id}
      variant={value === option.id ? "default" : "ghost"} className={cn(chip, value !== option.id && "bg-card hover:bg-card")} onClick={() => onChange(option.id)}>{option.text}</Button>)}</div>
  </fieldset>;
}

export function KindEditor({ tenantId, kind, overview }: { tenantId: string; kind: BookingKind | null; overview: BookingOverview }) {
  const t = useTranslations("Booking.kind"), u = useTranslations("ComponentsUiSheet"), request = useRequest(), router = useRouter(), back = `/workspaces/${tenantId}/bookings`;
  const api = `/api/workspaces/${tenantId}/booking`, me = overview.me, wide = useMediaQuery("(min-width: 1024px)");
  const [picking, setPicking] = useState<"breakMinutes" | "noticeHours" | "maxPerDay" | null>(null);
  const [form, setForm] = useState<KindInput>(kind ? inputOf(kind) : blank), [provider, setProvider] = useState<VideoProvider>(me.videoProvider ?? "zoom"), [link, setLink] = useState(me.videoLink ?? "");
  const [busy, setBusy] = useState(false), [tried, setTried] = useState(false), [asking, setAsking] = useState(false);
  const set = <K extends keyof KindInput>(key: K, value: KindInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  // The link says which app it is; the tiles choose only while there is no link.
  const chosen = videoProviderOf(link) ?? provider;
  // The meeting link is the member's own, one for every video meeting.
  const own = !kind || kind.hostUserId === me.userId, video = form.place === "video" && own;
  const badName = !form.name.trim(), badLink = video && !secure(link);
  const save = async () => {
    setTried(true);
    if (badName || badLink) return;
    setBusy(true);
    if (video && (link !== (me.videoLink ?? "") || chosen !== me.videoProvider)) {
      const saved = await request(`${api}/me`, { method: "PUT", body: { offered: me.offered, timeZone: chosenZone(me.timeZone), hours: me.hours, hideBusy: me.hideBusy, videoProvider: chosen, videoLink: link, waitingRoomSeen: true } });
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

  // Leaving with something typed or changed asks first: Back, links and closing the tab.
  const dirty = !busy && (JSON.stringify(form) !== JSON.stringify(kind ? inputOf(kind) : blank) || link !== (me.videoLink ?? ""));
  const { destination, setDestination, leave } = useUnsavedChangesGuard(dirty);
  const goBack = () => { if (dirty) setDestination(new URL(`${back}?tab=meetings`, location.href).href); else router.push(`${back}?tab=meetings`); };

  // What people see: the member's own hours and days off, without what is already taken.
  const zone = useOwnZone(me.timeZone);
  const [turned, setMonth] = useState<string | null>(null), [day, setDay] = useState<string | null>(null), [pick, setPick] = useState<string | null>(null);
  const free = useCallback((from: string, days: number) => freeSlots({ timeZone: chosenZone(me.timeZone, zone), hours: me.hours, daysOff: overview.daysOff, busy: [] },
    { id: "preview", minutes: form.minutes, breakMinutes: form.breakMinutes, noticeHours: form.noticeHours, maxPerDay: form.maxPerDay }, from, days, zone), [me, overview.daysOff, form, zone]);
  // It opens on the first month with a free time.
  const [now] = useState(() => Date.now());
  const month = useMemo(() => turned ?? monthStart(zoneDay(free(zoneDay(now, zone), 62)[0] ?? now, zone)), [turned, free, zone, now]);
  const slots = useMemo(() => free(month, 31), [free, month]);
  const title = kind ? kind.name : t("newTitle");
  const rules = [
    { key: "breakMinutes", label: t("break"), icon: Clock, tone: "orange", options: bookingBreaks, text: (n: number) => (n ? t("min", { n }) : t("none")) },
    { key: "noticeHours", label: t("notice"), icon: CalendarDays, tone: "blue", options: bookingNotice, text: (n: number) => t("hoursBefore", { n }) },
    { key: "maxPerDay", label: t("maxPerDay"), icon: List, tone: "violet", options: Array.from({ length: 12 }, (_, i) => i + 1), text: String },
  ] as const;
  const picked = rules.find((row) => row.key === picking);
  const toggle = (key: "emailBooked" | "emailDayBefore" | "emailHourBefore" | "active", label: string, icon: typeof Mail, tone: "green" | "orange" | "blue") =>
    <li className={rowLine}><div className={rowBody}><Tile icon={icon} tone={tone} /><label htmlFor={`toggle-${key}`} className="min-w-0 flex-1 font-semibold">{label}</label>
      <Switch id={`toggle-${key}`} checked={form[key]} onCheckedChange={(on) => set(key, on)} /></div></li>;
  const main = "h-[52px] w-full rounded-full text-base font-semibold";

  return <div className="min-w-0 max-lg:-mx-4 max-lg:-mt-4" data-booking-editor="" data-density="comfortable" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="editor">
    <div className="phone-header-curve phone-header-pin lg:hidden"><PhoneDetailHeader strong title={title} backLabel={t("backTitle")} onBack={goBack} /></div>
    <div className="space-y-5 max-lg:px-4 max-lg:pt-4 max-lg:pb-8">
      <div className="flex items-center justify-between gap-3 max-lg:sr-only">
        <div className="min-w-0"><Link href={back} prefetch={false} className="text-sm text-muted-foreground underline-offset-4 hover:underline">{t("backTitle")}</Link><h1 className="truncate text-page-title font-semibold tracking-tight">{title}</h1></div>
        {wide && <Button type="button" className="h-11 rounded-full bg-foreground px-5 text-background hover:bg-foreground/90" disabled={busy} onClick={() => void save()} data-booking-save="">{t(kind ? "save" : "create")}</Button>}
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <Field data-invalid={tried && badName || undefined}><FieldLabel htmlFor="kind-name" className={heading}>{t("name")}</FieldLabel>
              <Input id="kind-name" className={field} value={form.name} maxLength={80} aria-invalid={tried && badName || undefined} onChange={(event) => set("name", event.target.value)} />
              {tried && badName && <FieldError>{t("nameProblem")}</FieldError>}</Field>
            <Choice name="length" label={t("length")} value={form.minutes} options={bookingDurations.map((n) => ({ id: n, text: t("minutes", { n }) }))} onChange={(n) => set("minutes", n)} />
          </div>
          <div className="space-y-3">
            <Choice name="where" label={t("where")} value={form.place} options={bookingPlaces.map((place) => ({ id: place, text: t(place === "in_person" ? "inPerson" : place === "phone" ? "phone" : "video") }))} onChange={(place) => set("place", place)} />
            {form.place === "in_person" && <Field><FieldLabel htmlFor="kind-address" className={cn(heading, "max-lg:sr-only")}>{t("address")}</FieldLabel><InputGroup className={cn(field, "px-0")}>
              <InputGroupAddon className="ps-4"><MapPin aria-hidden="true" className="size-[19px]" /></InputGroupAddon>
              <InputGroupInput id="kind-address" placeholder={t("address")} className="text-base md:text-base" value={form.address} maxLength={200} onChange={(event) => set("address", event.target.value)} />
            </InputGroup></Field>}
            {video && <>
              <div role="radiogroup" aria-label={t("video")} className="grid grid-cols-3 gap-2" data-choice="provider">{videoProviders.map((id) => <button key={id} type="button" role="radio" aria-checked={chosen === id} onClick={() => setProvider(id)}
                className={cn("flex min-h-[78px] flex-col items-center justify-center gap-1.5 rounded-[18px] border-2 border-transparent bg-card px-1 text-[13.5px] font-medium shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", chosen === id && "border-primary")}>
                <VideoLogo provider={id} />{t(id)}</button>)}</div>
              <Field data-invalid={tried && badLink || undefined}><FieldLabel htmlFor="kind-link" className={heading}>{t("link")}</FieldLabel>
                <Input id="kind-link" type="url" inputMode="url" dir="ltr" className={field} value={link} maxLength={500} aria-invalid={tried && badLink || undefined} onChange={(event) => setLink(event.target.value)} />
                {tried && badLink && <FieldError>{t("linkProblem")}</FieldError>}</Field>
              <p className="px-1 text-center text-[13.5px] text-muted-foreground">{t("linkNote")}</p>
              {!me.waitingRoomSeen && <p className="rounded-2xl bg-muted p-3 text-sm" data-waiting-room="">{t("waitingRoom")}</p>}
            </>}
          </div>
          <section aria-labelledby="kind-rules" className="space-y-2"><h2 id="kind-rules" className={label}>{t("rules")}</h2>
            <ul className={bookingCard}>{rules.map((row) => <li key={row.key} className={rowLine}><button type="button" className={rowBody} onClick={() => setPicking(row.key)} data-booking-rule={row.key}>
              <Tile icon={row.icon} tone={row.tone} /><span className="min-w-0 flex-1 font-semibold">{row.label}</span><span className="text-muted-foreground">{row.text(form[row.key])}</span><Chevron />
            </button></li>)}</ul>
          </section>
          <section aria-labelledby="kind-emails" className="space-y-2"><h2 id="kind-emails" className={label}>{t("emails")}</h2>
            <ul className={bookingCard}>{toggle("emailBooked", t("emailBooked"), Mail, "green")}{toggle("emailDayBefore", t("emailDayBefore"), Bell, "orange")}{toggle("emailHourBefore", t("emailHourBefore"), Bell, "orange")}</ul>
          </section>
          {form.place === "in_person" && <Field><FieldLabel htmlFor="kind-directions" className={heading}>{t("directions")}</FieldLabel><Input id="kind-directions" className={field} value={form.directions} maxLength={500} onChange={(event) => set("directions", event.target.value)} /></Field>}
          {kind && <ul className={bookingCard}>{toggle("active", t("active"), CalendarCheck, "blue")}</ul>}
        </div>
        <aside className="hidden xl:block" aria-label={t("preview")}>
          <SlotPicker slots={slots} zone={zone} month={month} onMonth={(next) => { setMonth(next); setDay(null); setPick(null); }} day={day} onDay={(next) => { setDay(next); setPick(null); }} value={pick} onPick={setPick} />
        </aside>
      </div>
      <div className="space-y-3">
        {!wide && <Button type="button" className={main} disabled={busy} onClick={() => void save()} data-booking-save="">{t(kind ? "save" : "create")}</Button>}
        {kind && <Button type="button" variant="ghost" className="min-h-11 w-full rounded-full text-destructive lg:w-auto" onClick={() => setAsking(true)}>{t("delete")}</Button>}
      </div>
    </div>
    <PhoneDrawer open={picking !== null} onOpenChange={(open) => { if (!open) setPicking(null); }} title={picked?.label ?? ""}>
      {picked && <div role="radiogroup" aria-label={picked.label} className="px-4 pb-4">{picked.options.map((n) => <button key={n} type="button" role="radio" aria-checked={form[picked.key] === n} onClick={() => { set(picked.key, n as never); setPicking(null); }}
        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl px-3 text-start outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">{picked.text(n)}{form[picked.key] === n && <Check aria-hidden="true" className="size-[19px] text-primary" />}</button>)}</div>}
    </PhoneDrawer>
    <ConfirmDialog open={destination !== null} onOpenChange={(open) => { if (!open) setDestination(null); }} title={u("discardTitle")} description={u("discardBody")} cancelLabel={u("keepEditing")} confirmLabel={u("discard")} onConfirm={leave} />
    <ConfirmDialog tone="destructive" open={asking} onOpenChange={setAsking} title={t("deleteQuestion")} description={t("deleteBody")} cancelLabel={t("cancel")} confirmLabel={t("delete")} onConfirm={remove} />
  </div>;
}
