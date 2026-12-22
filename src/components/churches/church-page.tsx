"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Church, Globe, Home, Mail, MapPin, Phone, UsersRound } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ministryMapsLink } from "@/lib/ministry-profile";
import type { PublicEvent } from "@/lib/public-ministry";
import { notify } from "@/lib/toast";
import type { ChurchPageCard } from "@/server/home-church";

export type ChurchPageData = {
  church: ChurchPageCard & { logo: string | null };
  communities: { id: string; slug: string; name: string; summary: string | null }[];
  events: PublicEvent[]; eventsHandle: string | null;
  serving: { shifts: { id: string; roleName: string; title: string; startsAt: string }[]; canAssign: boolean };
};

type Row = { key: string; icon: React.ReactNode; title: string; detail?: string; href: string; external?: boolean };
const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : null;
const web = (value: string | null) => value && /^https:\/\//i.test(value) ? value : null;

function Rows({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return <section className="space-y-2" aria-label={title}>
    <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
    <ItemGroup className="gap-2">{rows.map((row) => <div key={row.key} role="listitem"><Item asChild size="sm" variant="outline" className="min-h-14 flex-nowrap">
      {row.external ? <a href={row.href} target="_blank" rel="noopener noreferrer"><RowContent row={row} /></a> : <Link href={row.href}><RowContent row={row} /></Link>}
    </Item></div>)}</ItemGroup>
  </section>;
}
function RowContent({ row }: { row: Row }) {
  return <>
    <ItemMedia variant="icon">{row.icon}</ItemMedia>
    <ItemContent className="min-w-0"><ItemTitle className="w-full break-words">{row.title}</ItemTitle>{row.detail && <ItemDescription>{row.detail}</ItemDescription>}</ItemContent>
    <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></ItemActions>
  </>;
}

/**
 * One church's page for the signed-in person: what the church made public, the home church choice (private to the person; choosing another one
 * replaces it after a question), and Serving only when they have a shift there or may assign people.
 */
export function ChurchPage({ data, currentHome }: { data: ChurchPageData; currentHome: { id: string; name: string } | null }) {
  const t = useTranslations("ChurchPage"), locale = useLocale(), router = useRouter();
  const { church, communities, events, eventsHandle, serving } = data;
  const [home, setHome] = useState(currentHome), [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);
  const mine = home?.id === church.ministryId;
  const when = (value: string, timeZone?: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", ...(timeZone ? { timeZone } : {}) }).format(new Date(value));

  async function send(method: "PUT" | "DELETE") {
    setBusy(true);
    const response = await fetch("/api/account/home-church", { method, ...(method === "PUT" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantId: church.ministryId }) } : {}) }).catch(() => null);
    setBusy(false);
    if (!response?.ok) { notify.error(t("failed")); return false; }
    setHome(method === "PUT" ? { id: church.ministryId, name: church.name } : null);
    router.refresh();
    return true;
  }

  const fields = church.fields;
  const links = Array.isArray(fields.socialLinks) ? fields.socialLinks as { label: string; url: string }[] : [];
  const contact: Row[] = [
    ...(text(fields.phone) ? [{ key: "phone", icon: <Phone aria-hidden="true" />, title: text(fields.phone)!, href: `tel:${text(fields.phone)!.replace(/\s+/g, "")}`, external: true }] : []),
    ...(text(fields.email) ? [{ key: "email", icon: <Mail aria-hidden="true" />, title: text(fields.email)!, href: `mailto:${text(fields.email)}`, external: true }] : []),
    ...(web(text(fields.website)) ? [{ key: "website", icon: <Globe aria-hidden="true" />, title: t("website"), href: web(text(fields.website))!, external: true }] : []),
    ...links.filter((link) => web(link.url)).map((link) => ({ key: link.url, icon: <Globe aria-hidden="true" />, title: link.label, href: link.url, external: true })),
  ];
  const times = Array.isArray(fields.serviceTimes) ? fields.serviceTimes as string[] : [];

  return <div className="space-y-6" data-church-page="">
    <div className="flex flex-col items-center gap-2 text-center">
      <Avatar aria-hidden="true" className="size-20">{church.logo && <AvatarImage src={church.logo} alt="" />}<AvatarFallback><Church className="size-8" /></AvatarFallback></Avatar>
      <h2 className="text-xl font-semibold">{church.name}</h2>
      {text(fields.tradition) && <p className="text-sm text-muted-foreground">{text(fields.tradition)}</p>}
      {text(fields.description) && <p className="max-w-prose text-sm whitespace-pre-line">{text(fields.description)}</p>}
    </div>
    <Button type="button" variant={mine ? "outline" : "default"} className="min-h-11 w-full" disabled={busy} aria-pressed={mine}
      onClick={() => mine ? void send("DELETE") : home ? setAsking(true) : void send("PUT")}>
      <Home aria-hidden="true" />{t(mine ? "removeHome" : "setHome")}</Button>
    <ConfirmDialog tone="neutral" open={asking} onOpenChange={setAsking} title={t("replaceTitle", { name: church.name })} description={t("replaceDescription", { current: home?.name ?? "" })}
      confirmLabel={t("replace")} cancelLabel={t("cancel")} onConfirm={async () => { if (!await send("PUT")) return t("failed"); }} />

    <Rows title={t("serving")} rows={serving.canAssign ? [{ key: "assign", icon: <UsersRound aria-hidden="true" />, title: t("assign"), href: `/workspaces/${church.ministryId}/volunteers` }] : []} />
    {serving.shifts.length > 0 && <section className="space-y-2" aria-label={t("yourShifts")}>
      <h2 className="text-sm font-medium text-muted-foreground">{t("yourShifts")}</h2>
      <ItemGroup className="gap-2">{serving.shifts.map((shift) => <Item key={shift.id} role="listitem" size="sm" variant="outline" className="min-h-14">
        <ItemContent><ItemTitle>{shift.title}</ItemTitle><ItemDescription>{[shift.roleName, when(shift.startsAt)].join(", ")}</ItemDescription></ItemContent></Item>)}</ItemGroup>
    </section>}

    <Rows title={t("visit")} rows={church.locations.map((location, index) => ({ key: `${index}`, icon: <MapPin aria-hidden="true" />,
      title: [location.address1, location.address2, location.city, location.country].filter(Boolean).join(", "), detail: location.serviceTimes.join(", ") || undefined,
      href: ministryMapsLink(location), external: true }))} />
    {times.length > 0 && <section aria-label={t("serviceTimes")} className="space-y-1"><h2 className="text-sm font-medium text-muted-foreground">{t("serviceTimes")}</h2>
      <ul className="text-sm">{times.map((time) => <li key={time}>{time}</li>)}</ul></section>}
    <Rows title={t("contact")} rows={contact} />
    <Rows title={t("communities")} rows={communities.map((community) => ({ key: community.id, icon: <UsersRound aria-hidden="true" />, title: community.name, detail: community.summary ?? undefined, href: `/communities/${community.slug}` }))} />
    <Rows title={t("events")} rows={eventsHandle ? events.map((event) => ({ key: event.slug, icon: <CalendarDays aria-hidden="true" />, title: event.title, detail: when(event.startsAt, event.timeZone), href: `/@${eventsHandle}/events/${event.slug}` })) : []} />
  </div>;
}
