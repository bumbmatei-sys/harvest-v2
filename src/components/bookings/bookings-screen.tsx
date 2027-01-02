/** Harvest-owned composition, no kit code of its own: PhoneDetailHeader, the shared segmented tabs, the soft rows and drawers. Drawn after docs/design/reference/booking (list, kinds, times, empty, dlist, dempty). */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Copy, ListFilter, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmptyState } from "@/components/empty-state";
import { Illustration } from "@/components/illustration/illustration";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { BookingDrawer } from "@/components/bookings/booking-drawer";
import { TimesEditor } from "@/components/bookings/times-editor";
import { Card, Chevron, Initials, Lines, Row, Tile, bookingCard, rowBody, rowLine } from "@/components/bookings/row";
import { kindLook } from "@/components/bookings/kind-look";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { useOwnZone } from "@/hooks/use-own-zone";
import { notify } from "@/lib/toast";
import { dayPrint, zoneDay } from "@/lib/booking-ui";
import { cn } from "@/lib/utils";
import { goUp } from "@/lib/go-up";
import type { BookingOverview, BookingTab, TeamBooking } from "@/lib/booking";
import { useServerRows } from "@/hooks/use-server-rows";

export type BookingsView = "booked" | "meetings" | "times";

const mainButton = "h-[52px]! w-full rounded-full text-base font-semibold";
const softPill = "h-11 rounded-full bg-card px-4 shadow-soft hover:bg-card";
const label = "px-1 text-sm font-medium text-muted-foreground";
const which3 = ["coming", "past", "cancelled"] as const;

export function BookingsScreen({ tenantId, view, overview: given, coming, shareLink, openId = null, mail = false, zones }: { /** Every time zone, listed on the server. */ zones: string[]; tenantId: string; view: BookingsView; overview: BookingOverview; coming: TeamBooking[]; /** The public page's address, built on the server. */ shareLink: string | null; /** A booking to open (from a notice). */ openId?: string | null; /** Emails are sent. */ mail?: boolean }) {
  const t = useTranslations("Booking"), format = useFormatter(), router = useRouter(), request = useRequest();
  const base = `/workspaces/${tenantId}/bookings`, wide = useMediaQuery("(min-width: 1024px)");
  const [overview, setOverview] = useServerRows(given), [which, setWhich] = useState<BookingTab>("coming"), [other, setOther] = useState<{ which: BookingTab; items: TeamBooking[] } | null>(null);
  const [upcoming, setUpcoming] = useServerRows(coming), [open, setOpen] = useState<string | null>(openId), [version, setVersion] = useState(0);
  const zone = useOwnZone(overview.me.timeZone);
  useEffect(() => {
    if (which === "coming" && version === 0) return;
    let current = true;
    void request<{ items: TeamBooking[] }>(`/api/workspaces/${tenantId}/booking/bookings?tab=${which}`, { method: "GET" }).then((result) => {
      if (!current) return;
      if (!result.ok) { notify.error(result.error); return; }
      if (which === "coming") setUpcoming(result.data.items); else setOther({ which, items: result.data.items });
    });
    return () => { current = false; };
  }, [which, version, tenantId, request, setUpcoming]);
  const items = which === "coming" ? upcoming : other?.which === which ? other.items : null;
  const days = [...new Set((items ?? []).map((item) => zoneDay(item.startsAt, zone)))];
  const canShare = !!shareLink && overview.kinds.some((kind) => kind.active);
  const copy = async () => {
    await navigator.clipboard.writeText(shareLink!).then(() => notify.success(t("linkCopied")), () => undefined);
  };
  const whichName = (id: BookingTab) => id === "coming" && overview.coming ? t("which.comingCount", { count: overview.coming }) : t(`which.${id}`);
  const newMeeting = (className: string, variant?: "outline") => <Button asChild variant={variant} className={className}><Link href={`${base}/meetings/new`} prefetch={false}><Plus aria-hidden="true" />{t("newMeeting")}</Link></Button>;
  const none = which === "coming"
    ? <EmptyState drawing={<Illustration name="emptyBookings" size="lg" />} title={t("empty.coming")} description={t("emptyHint")} headingLevel={2}
      action={canShare ? <Button type="button" variant={wide ? "outline" : "default"} className={cn(mainButton, "lg:w-[200px]")} onClick={() => void copy()} data-booking-empty-copy="">{t("copyLink")}</Button> : newMeeting(cn(mainButton, "lg:w-[200px]"), wide ? "outline" : undefined)} />
    : <p className="py-10 text-center text-sm text-muted-foreground">{t(`empty.${which}`)}</p>;
  const list = <div className="space-y-4" data-booking-list="">
    {wide && <div className="flex gap-2" role="group" aria-label={t("which.label")}>{which3.map((id) => <Button key={id} type="button" variant="ghost" aria-pressed={which === id}
      className={cn(softPill, which === id && "bg-foreground/[0.07] shadow-none hover:bg-foreground/[0.07]")} onClick={() => setWhich(id)}>{whichName(id)}</Button>)}</div>}
    {!wide && which !== "coming" && <h2 className={label}>{t(`which.${which}`)}</h2>}
    {items === null ? <div className="space-y-3" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      : items.length === 0 ? none
        : days.map((day) => <section key={day} className="space-y-2" aria-labelledby={`day-${day}`}>
          <h2 id={`day-${day}`} className={label}>{format.dateTime(dayPrint(day), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</h2>
          <Card>{items.filter((item) => zoneDay(item.startsAt, zone) === day).map((item) => <Row key={item.id} data-booking={item.id} lead={<Initials name={item.name} />} title={item.name}
            line={t("rowLine", { time: format.dateTime(new Date(item.startsAt), { hour: "numeric", minute: "2-digit", timeZone: zone }), kind: item.kind })} onClick={() => setOpen(item.id)} />)}</Card>
        </section>)}
  </div>;
  const kindCard = overview.kinds.length > 0 && <ul className={bookingCard}>{overview.kinds.map((kind) => <li key={kind.id} className={rowLine}>
    <Link href={`${base}/meetings/${kind.id}`} prefetch={false} data-booking-kind={kind.id} className={rowBody}>
      <Tile {...kindLook[kind.place]} />
      <Lines title={kind.name} line={[t(`kindLine.${kind.place}`, { minutes: kind.minutes }), overview.manageAll && kind.hostUserId !== overview.me.userId ? kind.hostName : null, kind.active ? null : t("off")].filter(Boolean).join(" · ")} />
      <Chevron />
    </Link>
  </li>)}</ul>;
  const times = <TimesEditor zones={zones} tenantId={tenantId} overview={overview} onChanged={setOverview} />;
  const bookedFilter = !wide && view === "booked" && <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("filter")} data-active={which !== "coming" || undefined}><ListFilter aria-hidden="true" className="size-[18px]" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuRadioGroup value={which} onValueChange={(next) => setWhich(next as BookingTab)}>
      {which3.map((id) => <DropdownMenuRadioItem key={id} value={id} className="min-h-11">{whichName(id)}</DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup></DropdownMenuContent>
  </DropdownMenu>;

  return <div className="min-w-0 max-lg:-mx-4 max-lg:-mt-4" data-bookings="" data-density="comfortable" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list">
    <div className="phone-header-curve phone-header-pin lg:hidden">
      <PhoneDetailHeader strong title={t("title")} backLabel={t("back")} onBack={() => goUp(router, `/workspaces/${tenantId}/home`)} action={bookedFilter || undefined} />
    </div>
    <div className="space-y-4 max-lg:px-4 max-lg:pt-4 max-lg:pb-8">
      <div className="flex items-center justify-between gap-3 max-lg:sr-only">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        {wide && <div className="flex gap-2">
          {canShare && <Button type="button" variant="ghost" className={softPill} onClick={() => void copy()} data-booking-copy=""><Copy aria-hidden="true" />{t("copyLink")}</Button>}
          {newMeeting("h-11 rounded-full px-5")}
        </div>}
      </div>
      {wide ? <div className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_25rem]">
        {list}
        <aside className="space-y-5">
          {overview.kinds.length > 0 && <section aria-labelledby="bookings-meetings" className="space-y-2" data-booking-kinds=""><h2 id="bookings-meetings" className={label}>{t("tabs.meetings")}</h2>{kindCard}</section>}
          <section aria-labelledby="bookings-times"><TimesEditor zones={zones} tenantId={tenantId} overview={overview} onChanged={setOverview} heading={<h2 id="bookings-times" className={label}>{t("tabs.times")}</h2>} /></section>
        </aside>
      </div> : <Tabs value={view} onValueChange={(next) => router.replace(next === "booked" ? base : `${base}?tab=${next}`, { scroll: false })} className="gap-4" data-segmented="">
        <TabsList aria-label={t("tabs.label")}>{(["booked", "meetings", "times"] as const).map((value) => <TabsTrigger key={value} value={value}>{t(`tabs.${value}`)}</TabsTrigger>)}</TabsList>
        <TabsContent value={view} tabIndex={-1} className="flex-none">{view === "booked" ? list : view === "meetings" ? <div className="space-y-4" data-booking-kinds="">{kindCard}{newMeeting(mainButton)}</div> : times}</TabsContent>
      </Tabs>}
    </div>
    <BookingDrawer mail={mail} tenantId={tenantId} id={open} onClose={() => setOpen(null)} onChanged={() => { setVersion((value) => value + 1); setOther(null); }} />
  </div>;
}
