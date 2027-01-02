/** Harvest-owned: the privacy request list and one request (missing screens `requests`, `request`). No kit code; the phone editor header, phone drawer, shared cards and fields. Nothing is sent from here. */
"use client";
import { useMinistryTimeZone } from "@/components/crm/ministry-time-zone";
import { zonedIsoDate, zonedStartOfDay } from "@/lib/time-zone";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, ChevronRight, Clock, Download, FileText, Lock, PenLine, Plus, Trash2, User } from "lucide-react";
import { BuilderHeader, builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { RecordPicker } from "@/components/crm/record-picker";
import { DatePicker } from "@/components/date-field";
import { EmptyState } from "@/components/empty-state";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { useRequest } from "@/hooks/use-request";
import { cn } from "@/lib/utils";
import { readAgainIfReachable } from "@/hooks/use-once";
import { exportLimitMessage } from "@/lib/download";

const kinds = ["access", "erasure", "correction", "restriction", "objection", "portability"] as const;
const refusals = ["manifestly_unfounded", "excessive", "identity_not_verified", "legal_exemption"] as const;
export type PrivacyRequest = {
  id: string; kind: typeof kinds[number]; version: number; verification: "pending" | "verified" | "failed"; outcome: "fulfilled" | "refused" | "withdrawn" | null;
  contactId: string | null; name: string | null; /** Sent from Settings: who, and what they wrote, while the request is open. */ from: { email: string; wrong: string; shouldBe: string } | null; asked: string; deadline: string; daysLeft: number; closed: string | null;
};

const kindIcon = { access: FileText, erasure: Trash2, correction: PenLine, restriction: Lock, objection: Lock, portability: FileText };
const kindTone = { access: "bg-[var(--hv-tile-blue)]", erasure: "bg-[var(--hv-tile-rose)]", correction: "bg-[var(--hv-tile-green)]", restriction: "bg-[var(--hv-tile-violet)]", objection: "bg-[var(--hv-tile-violet)]", portability: "bg-[var(--hv-tile-blue)]" };
const tile = "flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)]";
const line = "relative not-last:after:absolute not-last:after:inset-x-4 not-last:after:bottom-0 not-last:after:h-px not-last:after:bg-border not-last:after:content-['']";
const row = "flex min-h-16 w-full min-w-0 items-center gap-3 px-4 py-2 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";
const dark = "";

export function PrivacyRequests({ tenantId, requests, page, hasMore }: { tenantId: string; requests: PrivacyRequest[]; page: number; hasMore: boolean }) {
  const t = useTranslations("Privacy"), common = useTranslations("ComponentsAppShell");
  const [openId, setOpenId] = useState<string | null>(null), [adding, setAdding] = useState(false);
  const people = `/workspaces/${tenantId}/crm/people`, base = `/workspaces/${tenantId}/crm/privacy-requests`;
  const open = requests.filter((item) => !item.outcome), done = requests.filter((item) => item.outcome);
  const current = requests.find((item) => item.id === openId);
  const who = (item: PrivacyRequest) => item.name ?? t("noPerson");

  const item = (request: PrivacyRequest) => { const Icon = kindIcon[request.kind];
    return <li key={request.id} className={line}><button type="button" className={cn(row, "hover:bg-accent/40")} onClick={() => setOpenId(request.id)} data-privacy-request={who(request)}>
      <span aria-hidden="true" className={cn(tile, kindTone[request.kind])}><Icon className="size-5" /></span>
      <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{who(request)}</span><span className="block truncate text-sm text-muted-foreground">{t(`kinds.${request.kind}`)}</span></span>
      {request.outcome ? <span className="shrink-0 text-xs text-muted-foreground">{request.closed}</span>
        : <Badge className={cn("shrink-0", request.daysLeft <= 7 ? "bg-[color-mix(in_srgb,var(--hv-tile-rose)_16%,transparent)] text-[color-mix(in_srgb,var(--hv-tile-rose)_55%,var(--foreground))]" : "bg-muted text-foreground")}>{request.daysLeft < 0 ? t("late") : t("daysLeft", { count: request.daysLeft })}</Badge>}
    </button></li>; };
  const group = (title: string, items: PrivacyRequest[]) => items.length > 0 && <section aria-label={title} className="flex flex-col gap-2"><h2 className="px-1 text-sm font-medium text-muted-foreground">{title}</h2>
    <Card className="gap-0 overflow-hidden p-0"><ul>{items.map(item)}</ul></Card></section>;

  return <div className="mx-auto flex w-full min-w-0 flex-col gap-3.5 lg:max-w-3xl lg:pb-6" data-phone-fullscreen="" data-builder-screen="" data-tablet-screen="list" data-privacy-requests="">
    <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={people}
      menu={<PhoneRoundButton label={t("new")} onClick={() => setAdding(true)} data-privacy-new=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>} /></div>
    <div className="max-lg:hidden"><Button asChild variant="ghost" className="-ms-3 min-h-11"><Link href={people} prefetch={false}><ArrowLeft aria-hidden="true" className="rtl:rotate-180" />{t("back")}</Link></Button></div>
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden"><h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Button type="button" className="min-h-11" onClick={() => setAdding(true)} data-privacy-new=""><Plus aria-hidden="true" />{t("new")}</Button></header>
    {requests.length === 0 && <EmptyState icon={Lock} title={t("empty")} />}
    {group(t("open"), open)}
    {group(t("done"), done)}
    {(page > 1 || hasMore) && <div className="flex justify-center gap-2">
      {page > 1 && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={page === 2 ? base : `${base}?page=${page - 1}`} prefetch={false}>{t("newer")}</Link></Button>}
      {hasMore && <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href={`${base}?page=${page + 1}`} prefetch={false}>{t("older")}</Link></Button>}
    </div>}
    <PhoneSheet open={Boolean(current)} onOpenChange={(value) => { if (!value) setOpenId(null); }}>
      {current && <PhoneSheetContent fit title={who(current)} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-privacy-drawer="">
        <One key={current.id} tenantId={tenantId} request={current} />
      </PhoneSheetContent>}
    </PhoneSheet>
    <PhoneSheet open={adding} onOpenChange={setAdding}>
      {adding && <PhoneSheetContent fit title={t("new")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-privacy-new-drawer="">
        <NewRequest tenantId={tenantId} onDone={() => setAdding(false)} />
      </PhoneSheetContent>}
    </PhoneSheet>
  </div>;
}

function One({ tenantId, request: item }: { tenantId: string; request: PrivacyRequest }) {
  const t = useTranslations("Privacy"), send = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [refusing, setRefusing] = useState(false);
  const api = `/api/workspaces/${tenantId}/rights-requests`;
  async function change(next: { verification?: PrivacyRequest["verification"]; outcome?: PrivacyRequest["outcome"]; refusalReason?: string }) {
    setBusy(true); setError("");
    const result = await send(api, { method: "PATCH", body: { id: item.id, version: item.version, verification: next.verification ?? item.verification, outcome: next.outcome ?? null, ...(next.refusalReason ? { refusalReason: next.refusalReason } : {}) } });
    setBusy(false);
    if (result.ok) router.refresh(); else { setError(result.error); void readAgainIfReachable(() => router.refresh()); }
  }
  async function download() {
    setBusy(true); setError("");
    try {
      const response = await fetch(`${api}/${item.id}/export`, { method: "POST" });
      if (!response.ok) { setError(exportLimitMessage(response) ?? t("downloadFailed")); return; }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = /filename="([^"]+)"/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? "contact-data.json";
      link.click();
      URL.revokeObjectURL(link.href);
    } catch { setError(t("downloadFailed")); }
    finally { setBusy(false); }
  }
  const verified = item.verification === "verified";
  const copy = (item.kind === "access" || item.kind === "portability") && item.contactId !== null;
  return <div className="flex flex-col gap-3">
    <p className="text-center text-sm text-muted-foreground">{t("askedOn", { kind: t(`kinds.${item.kind}`), date: item.asked })}</p>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {item.from && <dl data-privacy-words="" className="rounded-2xl bg-[var(--hv-field)] px-4 py-3 text-sm [&_dd]:mb-3 [&_dd]:whitespace-pre-wrap [&_dd]:[overflow-wrap:anywhere] [&_dt]:text-muted-foreground">
      <dt>{t("wrong")}</dt><dd>{item.from.wrong}</dd><dt>{t("shouldBe")}</dt><dd>{item.from.shouldBe}</dd>
      <dt className="[overflow-wrap:anywhere]">{t("sentBy", { email: item.from.email })}</dt></dl>}
    <div className="overflow-hidden rounded-2xl bg-[var(--hv-field)] [&>*]:relative">
      <div className={cn(row, line)}><span aria-hidden="true" className={cn(tile, "bg-[var(--hv-tile-orange)]")}><Clock className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{t("answerBy", { date: item.deadline })}</span>
          <span className="block text-sm text-muted-foreground">{item.outcome ? t(`outcomes.${item.outcome}`) : item.daysLeft < 0 ? t("late") : t("daysLeft", { count: item.daysLeft })}</span></span></div>
      {item.contactId && <Link href={`/workspaces/${tenantId}/crm/people/${item.contactId}`} prefetch={false} className={cn(row, line)}><span aria-hidden="true" className={cn(tile, "bg-[var(--hv-tile-blue)]")}><User className="size-5" /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{item.name}</span><span className="block text-sm text-muted-foreground">{t("inPeople")}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground rtl:rotate-180" /></Link>}
      <div className={cn(row, line)}><span aria-hidden="true" className={cn(tile, verified ? "bg-[var(--hv-tile-green)]" : "bg-muted-foreground")}><Check className="size-5" /></span>
        <Label htmlFor="privacy-verified" className="min-w-0 flex-1 leading-normal"><span className="block"><span className="block text-[15px] font-semibold">{item.name ? t("reallyThem", { name: item.name.split(" ")[0]! }) : t("reallyPerson")}</span>
          <span className="block text-sm font-normal text-muted-foreground">{verified ? t("checked") : t("notChecked")}</span></span></Label>
        <Switch id="privacy-verified" checked={verified} disabled={busy || Boolean(item.outcome)} onCheckedChange={(value) => void change({ verification: value ? "verified" : "pending" })} /></div>
    </div>
    {!item.outcome && <>
      {/* Deleting is the person's own erase flow; closing the request deletes nothing. */}
      {item.kind === "erasure" && item.contactId && <>
        {verified ? <Button asChild className={cn(builderMainButton, dark)}><Link href={`/workspaces/${tenantId}/crm/people/${item.contactId}?erase=1`} prefetch={false} data-privacy-erase=""><Trash2 aria-hidden="true" />{t("deleteData")}</Link></Button>
          : <Button type="button" className={cn(builderMainButton, dark)} disabled><Trash2 aria-hidden="true" />{t("deleteData")}</Button>}
        <p className="text-center text-sm text-muted-foreground" data-privacy-not-deleted="">{t("notDeleted")}</p>
      </>}
      {copy && <Button type="button" className={cn(builderMainButton, dark)} disabled={busy || !verified} onClick={() => void download()}><Download aria-hidden="true" />{t("download")}</Button>}
      <Button type="button" variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy || !verified} onClick={() => void change({ outcome: "fulfilled" })}>{t("markDone")}</Button>
      {!refusing ? <Button type="button" variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold" disabled={busy} onClick={() => setRefusing(true)}>{t("cantDo")}</Button>
        : <div role="group" aria-label={t("cantDo")} className="overflow-hidden rounded-2xl bg-[var(--hv-field)]">
          {refusals.map((reason) => <button key={reason} type="button" className={phoneSheetOption} disabled={busy} onClick={() => void change({ outcome: "refused", refusalReason: reason })}>{t(`refusals.${reason}`)}</button>)}
          <button type="button" className={phoneSheetOption} disabled={busy} onClick={() => void change({ outcome: "withdrawn" })}>{t("withdrawn")}</button>
        </div>}
    </>}
  </div>;
}

function NewRequest({ tenantId, onDone }: { tenantId: string; onDone: () => void }) {
  const t = useTranslations("Privacy"), send = useRequest(), router = useRouter();
  const zone = useMinistryTimeZone();
  const [dates] = useState(() => { const now = Date.now(); return { today: zonedIsoDate(new Date(now), zone), earliest: zonedIsoDate(new Date(now - 364 * 86_400_000), zone) }; });
  const [person, setPerson] = useState<{ id: string; label: string } | null>(null), [kind, setKind] = useState<typeof kinds[number]>("access"), [received, setReceived] = useState(dates.today);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    const result = await send(`/api/workspaces/${tenantId}/rights-requests`, { method: "POST", body: { kind, contactId: person?.id ?? null, ...(received === dates.today ? {} : { receivedAt: new Date(zonedStartOfDay(Number(received.slice(0, 4)), Number(received.slice(5, 7)), Number(received.slice(8, 10)), zone).getTime() + 12 * 3_600_000).toISOString() }) } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh(); onDone();
  }
  return <form className={cn("flex flex-col gap-4", builderFields)} onSubmit={(event) => void save(event)}>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex flex-col gap-2"><Label>{t("person")}</Label>
      <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(found) => ({ id: String(found.id), label: String(found.name) })} exclude={person ? [person.id] : []} title={t("choosePerson")}
        placeholder={t("searchPeople")} emptyLabel={t("noneFound")} trigger={<Button type="button" variant="secondary" className="min-h-12 justify-start rounded-[14px] bg-[var(--hv-field)] font-normal" data-privacy-person=""><User aria-hidden="true" />{person?.label ?? t("choosePerson")}</Button>}
        onSelect={(found) => { setPerson({ id: found.id, label: found.label }); }} /></div>
    <div className="flex flex-col gap-2 [&>div]:w-full"><Label htmlFor="privacy-kind">{t("asks")}</Label>
      <NativeSelect id="privacy-kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>{kinds.map((value) => <NativeSelectOption key={value} value={value}>{t(`kinds.${value}`)}</NativeSelectOption>)}</NativeSelect></div>
    <div className="flex flex-col gap-2"><Label htmlFor="privacy-received">{t("received")}</Label><DatePicker id="privacy-received" required value={received} min={dates.earliest} max={dates.today} onChange={setReceived} className="h-12 rounded-[14px] border-0 bg-[var(--hv-field)]! shadow-none" /></div>
    <Button type="submit" className={cn(builderMainButton, dark)} disabled={busy || !received}>{t("add")}</Button>
  </form>;
}
