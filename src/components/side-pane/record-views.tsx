"use client";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { AtSign, Building2, CalendarDays, Flag, LockKeyhole, Mail, MapPin, Phone, SearchX, ShieldCheck, UserRound } from "lucide-react";
import type { ConsentLabel } from "@/lib/consent-labels";
import { consentTone } from "@/lib/crm-consent-tone";
import { initials } from "@/components/crm/format";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

type Load<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "denied" } | { state: "missing" } | { state: "failed" };

/**
 * Reads one record through the module's own read endpoint (the same service and permission check as its page). Fail closed: anything but a
 * 200 shows no record data; a 404 says it is not available, a 401/403 that this account has no access, anything else that it could not load.
 */
function useRecord<T>(url: string) {
  const [result, setResult] = useState<{ url: string; load: Load<T> }>({ url, load: { state: "loading" } });
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { cache: "no-store", credentials: "same-origin", signal: controller.signal })
      .then(async (response) => {
        const load: Load<T> = response.ok ? { state: "ready", data: await response.json() as T }
          : response.status === 404 || response.status === 400 ? { state: "missing" } : response.status === 401 || response.status === 403 ? { state: "denied" } : { state: "failed" };
        setResult({ url, load });
      })
      .catch(() => { if (!controller.signal.aborted) setResult({ url, load: { state: "failed" } }); });
    return () => controller.abort();
  }, [url]);
  return result.url === url ? result.load : { state: "loading" } as Load<T>;
}

function PaneLoading() {
  const t = useTranslations("SidePane");
  return <div role="status" aria-label={t("loading")} className="space-y-4"><div className="flex items-center gap-3"><Skeleton className="size-12 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-3.5 w-1/3" /></div></div>
    <Skeleton className="h-24 w-full" /><Skeleton className="h-16 w-full" /></div>;
}
/** No record data at all: the pane shows only why. */
export function PaneUnavailable({ state }: { state: "denied" | "missing" | "failed" }) {
  const t = useTranslations("SidePane");
  return <Empty data-side-pane-unavailable={state} className="border border-solid bg-card py-10"><EmptyHeader>
    <EmptyMedia variant="icon">{state === "denied" ? <LockKeyhole aria-hidden="true" /> : <SearchX aria-hidden="true" />}</EmptyMedia>
    <EmptyTitle>{t(state === "denied" ? "noAccess" : state === "missing" ? "notAvailable" : "couldNotLoad")}</EmptyTitle>
    {state === "failed" && <EmptyDescription>{t("tryAgain")}</EmptyDescription>}
  </EmptyHeader></Empty>;
}
function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <section className="space-y-2"><h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground [&_svg]:size-3.5">{icon}{title}</h3>{children}</section>;
}
function Row({ icon, label, value, href }: { icon: React.ReactNode; label: string; value: string; href?: string }) {
  return <Item role="listitem" size="sm" className="relative min-h-11 px-0 py-1 lg:min-h-0">
    <ItemMedia className="text-muted-foreground [&_svg]:size-4">{icon}</ItemMedia>
    <ItemContent className="min-w-0"><ItemDescription className="text-xs">{label}</ItemDescription>
      <ItemTitle className="max-w-full truncate text-sm font-normal">{href ? <a href={href} className="truncate after:absolute after:inset-0 hover:underline">{value}</a> : value}</ItemTitle></ItemContent>
  </Item>;
}

type Person = { id: string; name: string; createdAt: string; identifiers: { kind: "email" | "phone" | "social"; value: string }[];
  companies: { companyId: string; name: string; title: string | null; isPrimary: boolean }[]; effectiveConsents: { channel: string | null; purpose: string; status: string }[] };

/** CRM person in the pane: the record header, details and marketing preferences, read-only; editing stays on the record page. */
export function PersonPaneView({ tenantId, id, onHeading }: { tenantId: string; id: string; onHeading: (name: string | null) => void }) {
  const t = useTranslations("Crm"), old = useTranslations("AppWorkspacesContactsPage"), labels = useTranslations("ConsentLabels"), format = useFormatter();
  const load = useRecord<Person>(`/api/workspaces/${tenantId}/contacts/${id}`);
  const name = load.state === "ready" ? load.data.name : null;
  useEffect(() => { onHeading(name); }, [name, onHeading]);
  if (load.state === "loading") return <PaneLoading />;
  if (load.state !== "ready") return <PaneUnavailable state={load.state} />;
  const person = load.data, value = (kind: "email" | "phone" | "social") => person.identifiers.find((item) => item.kind === kind)?.value ?? "";
  const primary = person.companies.find((item) => item.isPrimary);
  return <div data-side-pane-record="person" className="space-y-5">
    <div className="flex items-center gap-3">
      <Avatar className="size-12 border" aria-hidden="true"><AvatarFallback className="bg-selected text-lg font-medium">{initials(person.name)}</AvatarFallback></Avatar>
      <div className="min-w-0"><p className="truncate text-base font-semibold">{person.name}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {primary && <span className="flex min-w-0 items-center gap-1.5"><Building2 className="size-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{primary.title ? t("roleAt", { role: primary.title, company: primary.name }) : primary.name}</span></span>}
          <span className="flex items-center gap-1.5"><CalendarDays className="size-3.5" aria-hidden="true" />{t("addedOn", { date: format.dateTime(new Date(person.createdAt), "date") })}</span>
        </p></div>
    </div>
    <Separator />
    <Section title={t("details")} icon={<UserRound aria-hidden="true" />}>
      <ItemGroup className="gap-0">
        <Row icon={<Mail aria-hidden="true" />} label={t("fields.email")} value={value("email") || t("notProvided")} href={value("email") ? `mailto:${value("email")}` : undefined} />
        <Row icon={<Phone aria-hidden="true" />} label={t("fields.phone")} value={value("phone") || t("notProvided")} href={value("phone") ? `tel:${value("phone").replace(/[^\d+]/g, "")}` : undefined} />
        {value("social") && <Row icon={<AtSign aria-hidden="true" />} label={t("fields.social")} value={value("social")} />}
      </ItemGroup>
    </Section>
    <Section title={old("marketingPreferences")} icon={<ShieldCheck aria-hidden="true" />}>
      <ItemGroup className="gap-2">{(["email", "sms", "social"] as const).map((channel) => {
        const latest = person.effectiveConsents.find((row) => row.channel === channel && row.purpose === "marketing");
        return <Item role="listitem" key={channel} size="sm" className="justify-between p-0"><ItemTitle className="text-xs">{labels(channel as ConsentLabel)}</ItemTitle>
          <StatusBadge tone={consentTone(latest?.status ?? "none")} label={latest ? labels(latest.status as ConsentLabel) : old("notRecorded")} /></Item>;
      })}</ItemGroup>
    </Section>
  </div>;
}

type Campaign = { id: string; name: string; type: string; status: string; description: string | null; mission: string | null; country: string | null; cityRegion: string | null;
  startDate: string | null; endDate: string | null; ownerName: string | null };

/** Campaign in the pane: name, type, status, dates, place and description, read-only; the dashboard and setup stay on the campaign page. */
export function CampaignPaneView({ tenantId, id, onHeading }: { tenantId: string; id: string; onHeading: (name: string | null) => void }) {
  const t = useTranslations("Campaigns"), format = useFormatter();
  const load = useRecord<Campaign>(`/api/workspaces/${tenantId}/campaigns/${id}`);
  const name = load.state === "ready" ? load.data.name : null;
  useEffect(() => { onHeading(name); }, [name, onHeading]);
  if (load.state === "loading") return <PaneLoading />;
  if (load.state !== "ready") return <PaneUnavailable state={load.state} />;
  const campaign = load.data;
  const day = (value: string) => format.dateTime(new Date(`${value.slice(0, 10)}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" });
  const dates = campaign.startDate ? campaign.endDate ? format.dateTimeRange(new Date(`${campaign.startDate.slice(0, 10)}T00:00:00Z`), new Date(`${campaign.endDate.slice(0, 10)}T00:00:00Z`), { dateStyle: "medium", timeZone: "UTC" }) : day(campaign.startDate) : null;
  const place = [campaign.cityRegion, campaign.country].filter(Boolean).join(", ");
  const typeKey = `types.${campaign.type}` as const, statusKey = `statuses.${campaign.status}` as const;
  return <div data-side-pane-record="campaign" className="space-y-5">
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-md border bg-card text-muted-foreground"><Flag className="size-5" /></span>
      <div className="min-w-0 space-y-1"><p className="break-words text-base font-semibold">{campaign.name}</p>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{t.has(typeKey) && <span>{t(typeKey)}</span>}{t.has(statusKey) && <Badge variant="secondary">{t(statusKey)}</Badge>}</div></div>
    </div>
    {(dates || place || campaign.ownerName || campaign.description || campaign.mission) && <><Separator />
    <Section title={t("details")} icon={<Flag aria-hidden="true" />}>
      <ItemGroup className="gap-0">
        {dates && <Row icon={<CalendarDays aria-hidden="true" />} label={t("dates")} value={dates} />}
        {place && <Row icon={<MapPin aria-hidden="true" />} label={t("location")} value={place} />}
        {campaign.ownerName && <Row icon={<UserRound aria-hidden="true" />} label={t("owner")} value={campaign.ownerName} />}
      </ItemGroup>
      {(campaign.description || campaign.mission) && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{campaign.description || campaign.mission}</p>}
    </Section></>}
  </div>;
}

