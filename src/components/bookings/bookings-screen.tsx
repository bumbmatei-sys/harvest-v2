/** Harvest-owned composition, no kit code of its own: the shared Tabs, chips, soft rows and drawers. Drawn after docs/design/reference/booking (list, kinds, times, dlist). */
"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarClock, Copy, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SegmentedTabsList, SegmentedTabsTrigger } from "@/components/ui/segmented-tabs";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PillRow } from "@/components/phone-nav/page-pills";
import { BookingDrawer } from "@/components/bookings/booking-drawer";
import { TimesEditor } from "@/components/bookings/times-editor";
import { Card, Initials, Row } from "@/components/bookings/row";
import { kindLook } from "@/components/bookings/kind-look";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { dayPrint, ownZone, zoneDay } from "@/lib/booking-ui";
import { joinParts } from "@/lib/social/join";
import type { BookingOverview, BookingTab, TeamBooking } from "@/lib/booking";

export type BookingsView = "booked" | "meetings" | "times";

export function BookingsScreen({ tenantId, view, overview: given, coming, shareLink }: { tenantId: string; view: BookingsView; overview: BookingOverview; coming: TeamBooking[]; /** The public page's address, built on the server. */ shareLink: string | null }) {
  const t = useTranslations("Booking"), format = useFormatter(), router = useRouter(), request = useRequest();
  const base = `/workspaces/${tenantId}/bookings`, wide = useMediaQuery("(min-width: 1024px)");
  const [overview, setOverview] = useState(given), [which, setWhich] = useState<BookingTab>("coming"), [other, setOther] = useState<{ which: BookingTab; items: TeamBooking[] } | null>(null);
  const [upcoming, setUpcoming] = useState(coming), [open, setOpen] = useState<string | null>(null), [version, setVersion] = useState(0);
  const zone = ownZone();
  useEffect(() => {
    if (which === "coming" && version === 0) return;
    let current = true;
    void request<{ items: TeamBooking[] }>(`/api/workspaces/${tenantId}/booking/bookings?tab=${which}`, { method: "GET" }).then((result) => {
      if (!current) return;
      if (!result.ok) { notify.error(result.error); return; }
      if (which === "coming") setUpcoming(result.data.items); else setOther({ which, items: result.data.items });
    });
    return () => { current = false; };
  }, [which, version, tenantId, request]);
  const items = which === "coming" ? upcoming : other?.which === which ? other.items : null;
  const days = [...new Set((items ?? []).map((item) => zoneDay(item.startsAt, zone)))];
  const copy = async () => {
    await navigator.clipboard.writeText(shareLink!).then(() => notify.success(t("linkCopied")), () => undefined);
  };
  const list = <div className="space-y-4" data-booking-list="">
    <PillRow id="booking-which" label={t("which.label")} dock={false} scroll={false}
      items={(["coming", "past", "cancelled"] as const).map((id) => ({ id, label: id === "coming" && overview.coming ? t("which.comingCount", { count: overview.coming }) : t(`which.${id}`), active: which === id, onSelect: () => setWhich(id) }))} />
    {items === null ? <div className="space-y-3" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      : items.length === 0 ? <EmptyState icon={CalendarClock} title={t(`empty.${which}`)} />
        : days.map((day) => <section key={day} className="space-y-2" aria-labelledby={`day-${day}`}>
          <h2 id={`day-${day}`} className="px-1 text-sm font-medium text-muted-foreground">{format.dateTime(dayPrint(day), { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" })}</h2>
          <Card>{items.filter((item) => zoneDay(item.startsAt, zone) === day).map((item) => <Row key={item.id} data-booking={item.id} lead={<Initials name={item.name} />} title={item.name}
            line={t("rowLine", { time: format.dateTime(new Date(item.startsAt), { hour: "numeric", minute: "2-digit", timeZone: zone }), kind: item.kind })} onClick={() => setOpen(item.id)} />)}</Card>
        </section>)}
  </div>;
  const kinds = <div className="space-y-3" data-booking-kinds="">
    {overview.kinds.length === 0 ? <EmptyState icon={CalendarClock} title={t("empty.meetings")} size="compact" />
      : <Card>{overview.kinds.map((kind) => <li key={kind.id} className="border-b border-[var(--hv-row-line)] last:border-b-0">
        <Link href={`${base}/meetings/${kind.id}`} prefetch={false} data-booking-kind={kind.id} className="flex min-h-16 items-center gap-3 px-3.5 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <AppTile app={kindLook[kind.place]} /><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{kind.name}</span>
            <span className="block truncate text-sm text-muted-foreground">{joinParts([t(`kindLine.${kind.place}`, { minutes: kind.minutes }), kind.active ? null : t("off"), overview.manageAll && kind.hostUserId !== overview.me.userId ? kind.hostName : null])}</span></span>
        </Link></li>)}</Card>}
    <Button asChild className="h-12 w-full rounded-full lg:hidden"><Link href={`${base}/meetings/new`} prefetch={false}><Plus aria-hidden="true" />{t("newMeeting")}</Link></Button>
  </div>;
  const times = <TimesEditor tenantId={tenantId} overview={overview} onChanged={setOverview} />;

  return <div className="min-w-0 space-y-4" data-bookings="">
    <div className="flex items-center justify-between gap-3 max-lg:sr-only">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div className="flex gap-2 max-lg:hidden">
        {shareLink && <Button type="button" variant="outline" className="rounded-full" onClick={() => void copy()}><Copy aria-hidden="true" />{t("copyLink")}</Button>}
        <Button asChild className="rounded-full"><Link href={`${base}/meetings/new`} prefetch={false}><Plus aria-hidden="true" />{t("newMeeting")}</Link></Button>
      </div>
    </div>
    {wide ? <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
      {list}
      <aside className="space-y-5"><section className="space-y-2" aria-label={t("tabs.meetings")}><h2 className="px-1 text-sm font-bold">{t("tabs.meetings")}</h2>{kinds}</section>
        <section className="space-y-2" aria-label={t("tabs.times")}><h2 className="px-1 text-sm font-bold">{t("tabs.times")}</h2>{times}</section></aside>
    </div> : <Tabs value={view} onValueChange={(next) => router.replace(next === "booked" ? base : `${base}?tab=${next}`, { scroll: false })} className="gap-4">
      <SegmentedTabsList aria-label={t("tabs.label")} className="w-full rounded-full! bg-foreground/[0.06] p-1 group-data-[orientation=horizontal]/tabs:h-auto max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:h-auto">
        {(["booked", "meetings", "times"] as const).map((value) => <SegmentedTabsTrigger key={value} value={value} className="flex-1 group-data-[orientation=horizontal]/tabs:h-11 max-lg:group-data-[orientation=horizontal]/tabs:my-0 max-lg:group-data-[orientation=horizontal]/tabs:py-0">{t(`tabs.${value}`)}</SegmentedTabsTrigger>)}
      </SegmentedTabsList>
      <TabsContent value={view} tabIndex={-1} className="flex-none">{view === "booked" ? list : view === "meetings" ? kinds : times}</TabsContent>
    </Tabs>}
    <BookingDrawer tenantId={tenantId} id={open} onClose={() => setOpen(null)} onChanged={() => { setVersion((value) => value + 1); setOther(null); }} />
  </div>;
}
