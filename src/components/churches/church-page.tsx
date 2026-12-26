"use client";

import { keptLines } from "@/lib/service-times";
import { languageName, publicHref } from "@/lib/discover-ui";
import { languageCodes } from "@/lib/language-codes";
import { accessibilityOptions } from "@/lib/ministry-profile";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Bell, BellOff, BookOpen, CalendarCheck, CalendarDays, Check, ChevronRight, Church, Ellipsis, Flag, Globe, Home, Link2, Mail, Languages, MapPin, Navigation, Phone, Share2, Trash2, UsersRound } from "lucide-react";

import { EarlyTap } from "@/components/early-tap";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NetworkMark } from "@/components/link-in-bio/bio-icons";
import { BioCover } from "@/components/link-in-bio/bio-header";
import { CalmCover } from "@/components/cards/calm-cover";
import { ChurchReportDialog } from "@/components/churches/church-report-dialog";
import { AskChurch, type AskPurpose } from "@/components/inquiries/ask-church";
import { useMyRequests } from "@/components/inquiries/my-requests";
import { RequestCard } from "@/components/inquiries/request-card";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { sundayTime, VisitSheet } from "@/components/churches/visit-sheet";
import { LazyChurchMap } from "@/components/churches/church-map-preview-lazy";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { networkOf } from "@/lib/creator-page";
import { addressLine, appleMapsLink, geoLink, googleMapsLink, mapsPlatform, type Destination } from "@/lib/directions";
import type { PublicEvent } from "@/lib/public-ministry";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";
import type { ChurchPageCard } from "@/server/home-church";

export type ChurchPageData = {
  following: boolean;
  church: ChurchPageCard & { logo: string | null; cover: string | null };
  communities: { id: string; slug: string; name: string; summary: string | null }[];
  courses: { id: string; slug: string; name: string; summary: string | null }[];
  events: PublicEvent[]; eventsHandle: string | null;
  serving: { shifts: { id: string; roleName: string; title: string; startsAt: string }[]; canAssign: boolean };
};

type Row = { key: string; icon?: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; href?: string; external?: boolean };
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const web = (value: string | null) => value && /^https:\/\//i.test(value) ? value : null;
const tall = "min-h-12 w-full";
/** The main buttons are round on a phone. */
const round = "max-lg:rounded-full";
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0] ?? "").join("").toUpperCase();

/** One section: a title and one card, its rows parted by thin lines. */
function Section({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return <section className={cn("space-y-2", className)} aria-label={title}><h2 className="px-1 text-sm font-medium text-muted-foreground">{title}</h2>
    <Card className="gap-0 overflow-hidden py-0">{children}</Card></section>;
}
function Rows({ rows }: { rows: Row[] }) {
  return <ul className="divide-y">{rows.map((row) => <li key={row.key}>
    {!row.href ? <div className={line}><RowContent row={row} /></div>
      : row.external ? <a href={row.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className={cn(line, pressable)}><RowContent row={row} /></a>
        : <Link href={row.href} className={cn(line, pressable)}><RowContent row={row} /></Link>}
  </li>)}</ul>;
}
const line = "flex min-h-13 items-center gap-3 px-4 py-2.5";
const pressable = "outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";
function RowContent({ row }: { row: Row }) {
  return <>
    {row.icon && <span className="flex shrink-0 text-muted-foreground [&_svg]:size-[18px]">{row.icon}</span>}
    <span className="min-w-0 flex-1 text-sm break-words">{row.title}{row.detail && <span className="block text-muted-foreground">{row.detail}</span>}</span>
    {row.href && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
  </>;
}
function ListSection({ title, rows, className }: { title: string; rows: Row[]; className?: string }) {
  return rows.length ? <Section title={title} className={className}><Rows rows={rows} /></Section> : null;
}

/**
 * One church's profile for the signed-in person: what the church made public, directions in their own maps app, the home church choice (private to the
 * person; choosing another one replaces it after a question), and Serving only when they have a shift there or may assign people. Empty things are not shown.
 */
export function ChurchPage({ data, currentHome }: { data: ChurchPageData; currentHome: { id: string; name: string } | null }) {
  const offers = useTranslations("Accessibility");
  const t = useTranslations("ChurchPage"), list = useTranslations("MyChurches"), bio = useTranslations("LinkInBio.public"), locale = useLocale(), router = useRouter();
  const { church, communities, courses, events, eventsHandle, serving } = data;
  const [following, setFollowing] = useState(data.following), [visit, setVisit] = useState(false);
  const [home, setHome] = useState(currentHome), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false), [choosing, setChoosing] = useState(false);
  const mine = home?.id === church.ministryId;
  const [reporting, setReporting] = useState(false);

  // The device's own share sheet where there is one; otherwise the link is copied.
  async function share() {
    const url = window.location.href;
    if (navigator.share) { await navigator.share({ title: church.name, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); notify.success(t("linkCopied")); } catch { notify.error(t("failed")); }
  }
  // Contact and visit requests: a listed church only, one unanswered at a time.
  const asked = useMyRequests(), requests = useTranslations("Requests"), [asking_, setPurpose] = useState<AskPurpose | null>(null);
  const request = asked.requests.find((item) => item.ministryId === church.ministryId);
  const mayAsk = church.listed && request?.status !== "sent";

  async function send(method: "PUT" | "DELETE") {
    setBusy(true);
    const response = await fetch("/api/account/home-church", { method, ...(method === "PUT" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantId: church.ministryId }) } : {}) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { notify.error(t("failed")); return false; }
    setHome(method === "PUT" ? { id: church.ministryId, name: church.name } : null);
    router.refresh();
    return true;
  }

  async function follow() {
    setBusy(true);
    const response = await fetch("/api/account/churches", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantId: church.ministryId, follow: !following }) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { notify.error(t("failed")); return; }
    setFollowing(!following);
    router.refresh();
  }

  const fields = church.fields, place = church.locations[0];
  const destination: Destination | null = place ? { name: church.name, address: addressLine(place),
    pin: place.latitude != null && place.longitude != null ? { latitude: place.latitude, longitude: place.longitude } : null } : null;
  function directions() {
    const platform = mapsPlatform(navigator.userAgent, navigator.maxTouchPoints);
    if (platform === "apple") setChoosing(true);
    else if (platform === "android") window.location.assign(geoLink(destination!));
    else window.open(googleMapsLink(destination!), "_blank", "noopener,noreferrer");
  }

  // Days are 1 Monday to 7 Sunday; 1 January 2024 was a Monday. Times are the church's own wall clock, so they are formatted as they are.
  const weekday = (day: number) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, day)));
  const clock = (time: string) => new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(`2024-01-01T${time}:00Z`));
  const services = church.locations.flatMap((location, index) => (location.services ?? []).map((service) => ({ ...service, where: church.locations.length > 1 ? location.name : null, key: `${index}-${service.day}-${service.time}-${service.name}` })))
    .sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
  // The old free lines stay for the weekdays no planned service covers (lib/service-times.ts).
  const lines = [...new Set([...(Array.isArray(fields.serviceTimes) ? keptLines(fields.serviceTimes as string[], services) : []),
    ...church.locations.flatMap((location) => keptLines(location.serviceTimes, location.services ?? []))])];
  const sunday = services.filter((service) => service.day === 7), week = services.filter((service) => service.day !== 7);
  const serviceList = (list: typeof services) => <ul className="divide-y">{list.map((service) => <li key={service.key} className={line}>
    <span className="w-24 shrink-0 text-sm text-muted-foreground" suppressHydrationWarning>{weekday(service.day)}</span>
    <span className="min-w-0 flex-1 text-sm break-words">{service.name}{service.where && <span className="block text-muted-foreground">{service.where}</span>}</span>
    <span className="shrink-0 text-sm font-medium tabular-nums" suppressHydrationWarning>{clock(service.time)}</span>
  </li>)}</ul>;

  const phone = text(fields.phone), email = text(fields.email), website = web(text(fields.website));
  // The website has its own row; it is not drawn a second time among the icons.
  const links = (Array.isArray(fields.socialLinks) ? fields.socialLinks as { label: string; url: string }[] : []).filter((link) => web(link.url) && link.url !== website);
  const contact: Row[] = [
    ...(phone ? [{ key: "phone", icon: <Phone aria-hidden="true" />, title: phone, href: `tel:${phone.replace(/\s+/g, "")}`, external: true }] : []),
    ...(email ? [{ key: "email", icon: <Mail aria-hidden="true" />, title: email, href: `mailto:${email}`, external: true }] : []),
    ...(website ? [{ key: "website", icon: <Globe aria-hidden="true" />, title: t("website"), href: website, external: true }] : []),
  ];
  const when = (value: string, timeZone: string) => <span suppressHydrationWarning>{new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value))}</span>;

  const pastor = text(fields.pastor), about = text(fields.description);
  // Only what the church ticked is here; a church that ticked nothing has no such section.
  const chosen = (value: unknown, known: readonly string[]) => Array.isArray(value) ? (value as string[]).filter((item) => known.includes(item)) : [];
  const spoken = chosen(fields.languages, languageCodes), access = chosen(fields.accessibility, accessibilityOptions);
  const facts: Row[] = [
    ...(spoken.length ? [{ key: "languages", icon: <Languages aria-hidden="true" />, title: spoken.map((code) => languageName(code, locale)).join(", ") }] : []),
    ...access.map((value) => ({ key: value, icon: <Check aria-hidden="true" />, title: offers(value as (typeof accessibilityOptions)[number]) })),
  ];
  const hasServices = services.length > 0 || lines.length > 0, hasContact = contact.length > 0 || links.length > 0, hasServing = serving.canAssign || serving.shifts.length > 0;
  // Two columns on a wide screen only when both have something; otherwise one centred column. On a phone the order classes give one list.
  const two = (facts.length > 0 || hasServices || !!about || !!pastor || hasServing || communities.length > 0 || courses.length > 0 || !!eventsHandle) && (hasContact || !!destination?.pin);
  const column = cn("max-lg:contents lg:flex lg:min-w-0 lg:flex-col", two ? "lg:gap-6" : "lg:gap-5");

  return <div className="space-y-5" data-church-page="">
    <div>
      <div className="-mx-4 overflow-hidden lg:mx-0 lg:rounded-2xl" data-church-cover={church.cover ? "image" : "none"}>
        {church.cover ? <BioCover cover={church.cover} className="h-48 @md:h-48 lg:h-60" /> : <div className="relative h-48 lg:h-60"><CalmCover seed={church.ministryId} className="absolute inset-0" /></div>}
      </div>
      <div className="-mt-12 flex flex-col items-center gap-1 text-center">
        <Avatar aria-hidden="true" className="relative size-24 ring-4 ring-background">{church.logo && <AvatarImage src={church.logo} alt="" className="object-cover" />}<AvatarFallback><Church className="size-9" /></AvatarFallback></Avatar>
        <h2 className="pt-2 text-2xl font-semibold tracking-tight break-words">{church.name}</h2>
        {text(fields.tradition) && <p className="text-sm text-muted-foreground">{text(fields.tradition)}</p>}
      </div>
    </div>

    {/* Stacked on a phone; from 1024px Directions and the home church choice sit side by side, equal widths, centred. */}
    <div className={cn("mx-auto w-full max-w-sm space-y-2", destination && "lg:grid lg:max-w-xl lg:items-center lg:gap-2 lg:space-y-0 [&>*]:lg:min-w-0", destination && (church.listed || following || mine ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" : "lg:grid-cols-2"))} data-church-primary="">
      {destination && <Button type="button" data-round="" className={cn(tall, round)} onClick={directions}><Navigation aria-hidden="true" />{t("directions")}</Button>}
      {/* The home church choice; following, a visit and removal are in the ••• menu. */}
      <div className={cn("flex items-center justify-center gap-2", destination && "lg:contents")}>
        {mine
          ? <p className="flex min-h-12 flex-1 items-center justify-center gap-1.5 text-sm text-muted-foreground"><Check aria-hidden="true" className="size-4" />{t("yourHome")}</p>
          : <EarlyTap><Button type="button" variant="outline" data-round="" className={cn("min-h-12 flex-1", round)} disabled={busy} onClick={() => home ? setAsking(true) : void send("PUT")}><Home aria-hidden="true" />{t("setHome")}</Button></EarlyTap>}
        {/* Following is only for churches in the directory. */}
        {(church.listed || following || mine) && <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" data-round="" className={cn("size-12 shrink-0", round)} aria-label={t("more")} disabled={busy}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {(church.listed || following) && <DropdownMenuItem className="min-h-11" onSelect={() => void follow()}>{following ? <BellOff aria-hidden="true" /> : <Bell aria-hidden="true" />}{list(following ? "unfollow" : "follow")}</DropdownMenuItem>}
            {mayAsk && <DropdownMenuItem className="min-h-11" onSelect={() => setPurpose("visit")}><CalendarCheck aria-hidden="true" />{requests("askVisit")}</DropdownMenuItem>}
            {mayAsk && <DropdownMenuItem className="min-h-11" onSelect={() => setPurpose("contact")}><Mail aria-hidden="true" />{requests("contact")}</DropdownMenuItem>}
            <DropdownMenuItem className="min-h-11" onSelect={() => setVisit(true)}><CalendarDays aria-hidden="true" />{list("planVisit")}</DropdownMenuItem>
            {church.listed && <DropdownMenuItem className="min-h-11" onSelect={() => void share()}><Share2 aria-hidden="true" />{t("share")}</DropdownMenuItem>}
            {church.listed && <DropdownMenuItem className="min-h-11" onSelect={() => setReporting(true)}><Flag aria-hidden="true" />{t("reportListing")}</DropdownMenuItem>}
            {mine && <DropdownMenuItem className="min-h-11" onSelect={() => void send("DELETE")}><Trash2 aria-hidden="true" />{t("removeHome")}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>}
      </div>
    </div>
    <AskChurch churchId={church.ministryId} churchName={church.name} purpose={asking_} onClose={() => setPurpose(null)} onSent={() => void asked.reload()} />
    {request && <div className="mx-auto w-full max-w-xl"><RequestCard request={request} title={requests("yours")} onWithdraw={asked.withdraw} /></div>}
    <VisitSheet open={visit} onOpenChange={setVisit} church={church.name} time={sundayTime(services, lines)} />
    <ChurchReportDialog tenantId={church.ministryId} open={reporting} onOpenChange={setReporting} />
    <ConfirmDialog tone="neutral" open={asking} onOpenChange={setAsking} title={t("replaceTitle", { name: church.name })} description={t("replaceDescription", { current: home?.name ?? "" })}
      confirmLabel={t("replace")} cancelLabel={t("cancel")} onConfirm={async () => { if (!await send("PUT")) return t("failed"); }} />
    {destination && <PhoneSheet open={choosing} onOpenChange={setChoosing}>
      <PhoneSheetContent title={t("directions")} closeLabel={t("close")} aria-describedby={undefined}>
        <div className="flex flex-col gap-2 pb-2">
          {([["appleMaps", appleMapsLink(destination)], ["googleMaps", googleMapsLink(destination)]] as const).map(([key, href]) => <Button key={key} asChild variant="secondary" className={tall}>
            <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={() => setChoosing(false)}>{t(key)}</a></Button>)}
        </div>
      </PhoneSheetContent>
    </PhoneSheet>}

    <div className={cn("flex flex-col gap-5", two ? "lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 lg:pt-2" : "mx-auto w-full max-w-xl")}>
      <div className={column}>
        {hasServing && <div className="order-1 space-y-5">
          <ListSection title={t("serving")} rows={serving.canAssign ? [{ key: "assign", icon: <UsersRound aria-hidden="true" />, title: t("assign"), href: `/workspaces/${church.ministryId}/volunteers` }] : []} />
          <ListSection title={t("yourShifts")} rows={serving.shifts.map((shift) => ({ key: shift.id, icon: <CalendarDays aria-hidden="true" />, title: shift.title,
            detail: <>{shift.roleName}<br />{when(shift.startsAt, church.timeZone)}</> }))} />
        </div>}
        {hasServices && <Section title={t("services")} className="order-2">
          {sunday.length > 0 && <div role="group" aria-label={t("sunday")}>{serviceList(sunday)}</div>}
          {week.length > 0 && <div role="group" aria-label={t("week")} className={cn(sunday.length > 0 && "border-t")}>
            <h3 className="px-4 pt-3 text-xs font-medium text-muted-foreground">{t("week")}</h3>{serviceList(week)}</div>}
          {lines.length > 0 && <ul aria-label={t("otherTimes")} className={cn("divide-y", services.length > 0 && "border-t")}>{lines.map((item) => <li key={item} className={cn(line, "text-sm break-words")}>{item}</li>)}</ul>}
        </Section>}
        {pastor && <Section title={t("pastor")} className="order-4"><div className={line}>
          <Avatar aria-hidden="true" className="size-9"><AvatarFallback className="text-xs font-semibold">{initials(pastor)}</AvatarFallback></Avatar>
          <p className="min-w-0 text-sm break-words">{pastor}</p></div></Section>}
        <ListSection title={t("facts")} className="order-5" rows={facts} />
        {about && <Section title={t("about")} className="order-5"><p className="px-4 py-3 text-sm whitespace-pre-line break-words">{about}</p></Section>}
        <ListSection title={t("communities")} className="order-7" rows={communities.map((community) => ({ key: community.id, icon: <UsersRound aria-hidden="true" />, title: community.name, detail: community.summary ?? undefined, href: `/communities/${community.slug}` }))} />
        <ListSection title={t("courses")} className="order-7" rows={courses.map((course) => ({ key: course.id, icon: <BookOpen aria-hidden="true" />, title: course.name, detail: course.summary ?? undefined, href: publicHref({ type: "course", slug: course.slug }) }))} />
        <ListSection title={t("events")} className="order-8" rows={eventsHandle ? events.map((event) => ({ key: event.slug, icon: <CalendarDays aria-hidden="true" />, title: event.title, detail: when(event.startsAt, event.timeZone), href: `/@${eventsHandle}/events/${event.slug}` })) : []} />
      </div>
      <div className={column}>
        {church.locations.length > 0 && <Section title={t("address")} className="order-3">
          {destination?.pin && <LazyChurchMap {...destination.pin} label={t("mapPreview")} onDirections={directions} />}
          <Rows rows={church.locations.map((location, index) => ({ key: `${index}-${location.address1}`, icon: <MapPin aria-hidden="true" />, title: addressLine(location) }))} />
        </Section>}
        {hasContact && <Section title={t("contact")} className="order-6">
          {contact.length > 0 && <Rows rows={contact} />}
          {links.length > 0 && <ul className={cn("flex flex-wrap justify-center gap-2 p-3", contact.length > 0 && "border-t")} data-church-socials="">{links.map((link) => {
            const network = networkOf(link.url);
            return <li key={link.url}><a href={link.url} target="_blank" rel="nofollow noopener noreferrer" referrerPolicy="no-referrer"
              aria-label={network === "website" ? link.label : bio("socialLabel", { name: church.name, network: bio(`networks.${network}`) })}
              className="flex size-11 items-center justify-center rounded-full border outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50">
              {network === "website" ? <Link2 aria-hidden="true" className="size-5" /> : <NetworkMark network={network} />}</a></li>;
          })}</ul>}
        </Section>}
      </div>
    </div>
  </div>;
}
