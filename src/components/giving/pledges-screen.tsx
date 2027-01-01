/** Harvest-owned: the ministry's pledges (missing screens `pledges`). No kit code; the shared screen frame, chips, cards, progress, drawers and fields. Amounts of different currencies are never added together. */
"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Handshake, Plus, User, X } from "lucide-react";
import { builderFields, builderMainButton } from "@/components/builder/builder-phone";
import { PersonPicker } from "@/components/crm/person-field";
import { DatePicker } from "@/components/date-field";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { useRequest } from "@/hooks/use-request";
import { readAgainIfReachable } from "@/hooks/use-once";
import { useEntrySend } from "@/hooks/use-entry-send";
import { AlreadySavedQuestion } from "@/components/already-saved-question";
import { parseCents, shortCents } from "@/lib/fundraising";
import { cn } from "@/lib/utils";
import { line, MoneyScreen, rowClass } from "./giving-people-parts";

export type PledgeItem = { id: string; fundraisingId: string; fundraising: string; name: string | null; contactId: string | null; amountCents: string; giftedCents: string; currency: string;
  status: "pending" | "accepted" | "cancelled"; version: number; /** "March 1", worded by the server. */ due: string | null; /** Days past the date while money is still open. */ lateDays: number };
type Tab = "open" | "late" | "done";

const left = (pledge: PledgeItem) => { const rest = BigInt(pledge.amountCents) - BigInt(pledge.giftedCents); return rest > 0n ? rest : 0n; };
const isDone = (pledge: PledgeItem) => pledge.status === "cancelled" || left(pledge) === 0n;

export function PledgesScreen({ tenantId, pledges, fundraisers, canRecord, canCreate, currencies }: { tenantId: string; pledges: PledgeItem[]; fundraisers: { id: string; title: string }[]; canRecord: boolean; canCreate: boolean; /** The ministry's own first. */ currencies: string[] }) {
  const t = useTranslations("GivingPeople.pledges"), common = useTranslations("ComponentsAppShell"), locale = useLocale();
  const [tab, setTab] = useState<Tab>("open"), [openId, setOpenId] = useState<string | null>(null), [adding, setAdding] = useState(false), [saving, setSaving] = useState(false);
  const money = (cents: bigint | string, currency: string) => shortCents(String(cents), currency, locale);
  const late = pledges.filter((pledge) => !isDone(pledge) && pledge.lateDays > 0);
  const shown = pledges.filter((pledge) => tab === "done" ? isDone(pledge) : tab === "late" ? !isDone(pledge) && pledge.lateDays > 0 : !isDone(pledge));
  const rank = (currency: string) => { const found = currencies.indexOf(currency); return found < 0 ? currencies.length : found; };
  // One card for each currency, the ministry's own first; cancelled pledges are not owed.
  const totals = [...new Set(pledges.map((pledge) => pledge.currency))].sort((x, y) => rank(x) - rank(y) || x.localeCompare(y)).flatMap((currency) => {
    const live = pledges.filter((pledge) => pledge.currency === currency && pledge.status !== "cancelled");
    if (!live.length) return [];
    const promised = live.reduce((sum, pledge) => sum + BigInt(pledge.amountCents), 0n), open = live.reduce((sum, pledge) => sum + left(pledge), 0n);
    return [{ currency, promised, open, received: promised - open }];
  });
  const current = pledges.find((pledge) => pledge.id === openId);
  const add = canRecord && fundraisers.length > 0;

  return <MoneyScreen title={t("title")} back={`/workspaces/${tenantId}/giving/fundraising`} backLabel={t("back")} data-pledges=""
    phoneAction={add ? <PhoneRoundButton label={t("new")} onClick={() => setAdding(true)} data-pledge-new=""><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton> : undefined}
    action={add ? <Button type="button" data-round="" className="min-h-11 rounded-full px-5" onClick={() => setAdding(true)} data-pledge-new=""><Plus aria-hidden="true" />{t("new")}</Button> : undefined}>
    {pledges.length === 0 ? <EmptyState icon={Handshake} illustration="emptyGiving" title={t("empty")} action={add
      ? <Button type="button" data-round="" className="min-h-11 rounded-full px-5 max-lg:min-h-12 max-lg:w-full" onClick={() => setAdding(true)}><Plus aria-hidden="true" />{t("new")}</Button>
      // A pledge belongs to a fundraiser: without one, the way forward is to make one.
      : canCreate && !fundraisers.length ? <Button asChild data-round="" className="min-h-11 rounded-full px-5 max-lg:min-h-12 max-lg:w-full"><Link href={`/workspaces/${tenantId}/giving/fundraising?create=fundraiser`}><Plus aria-hidden="true" />{t("newFundraiser")}</Link></Button> : undefined} /> : <>
      {totals.map((total) => <Card key={total.currency} className="gap-2 p-4" data-pledge-total={total.currency}>
        <span className="text-sm text-muted-foreground">{t("stillOpen")}</span>
        <span className="text-3xl font-bold tabular-nums">{money(total.open, total.currency)}</span>
        <Progress className="bg-muted [&_[data-slot=progress-indicator]]:bg-[var(--hv-tile-green)]" aria-label={t("stillOpen")} value={Number(total.received * 100n / total.promised)} />
        <span className="text-sm text-muted-foreground">{t("received", { received: money(total.received, total.currency), promised: money(total.promised, total.currency) })}</span>
      </Card>)}
      <ChipRow label={t("show")} labelHidden className="mx-0 px-0" chips={(["open", "late", "done"] as const).map((id) => ({ id, label: id === "late" && late.length ? t("lateCount", { count: late.length }) : t(id), active: tab === id, onSelect: () => setTab(id) }))} />
      {shown.length === 0 ? <EmptyState icon={Handshake} size="compact" title={t("none")} /> : <Card className="gap-0 overflow-hidden p-0"><ul>{shown.map((pledge) => <li key={pledge.id} className={line}>
        <button type="button" className={cn(rowClass, "hover:bg-accent/40")} onClick={() => setOpenId(pledge.id)} data-pledge={pledge.name ?? ""}>
          <InitialsCircle name={pledge.name ?? "?"}>{pledge.name ? undefined : <User aria-hidden="true" className="size-4" />}</InitialsCircle>
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{pledge.name ?? t("noName")}</span>
            <span className="block truncate text-sm text-muted-foreground">{pledge.lateDays > 0 && !isDone(pledge) ? t("lineLate", { fundraising: pledge.fundraising, days: pledge.lateDays }) : pledge.due ? t("lineDue", { fundraising: pledge.fundraising, date: pledge.due }) : pledge.fundraising}</span></span>
          <span className="shrink-0 text-end"><span className="block text-[15px] font-semibold tabular-nums">{money(pledge.amountCents, pledge.currency)}</span>
            <span className="block text-xs text-muted-foreground tabular-nums">{pledge.status === "cancelled" ? t("cancelled") : left(pledge) === 0n ? t("paid") : t("left", { amount: money(left(pledge), pledge.currency) })}</span></span>
        </button></li>)}</ul></Card>}
    </>}
    <PhoneSheet open={Boolean(current)} onOpenChange={(value) => { if (!value) setOpenId(null); }}>
      {current && <PhoneSheetContent fit title={current.name ?? t("noName")} closeLabel={common("phoneBack")} data-pledge-drawer="">
        <One key={`${current.id}:${current.version}`} tenantId={tenantId} pledge={current} canRecord={canRecord} money={money} />
      </PhoneSheetContent>}
    </PhoneSheet>
    {/* A save on its way keeps the drawer: its answer, and what was typed, have somewhere to land. */}
    <PhoneSheet open={adding} onOpenChange={(value) => { if (value || !saving) setAdding(value); }}>
      {adding && <PhoneSheetContent staysOpen={saving} busy={saving} fit title={t("new")} closeLabel={common("phoneBack")} className="max-h-[94dvh] overflow-y-auto" data-pledge-new-drawer="">
        <NewPledge tenantId={tenantId} fundraisers={fundraisers} onSaving={setSaving} onDone={() => setAdding(false)} />
      </PhoneSheetContent>}
    </PhoneSheet>
  </MoneyScreen>;
}

/** What the server can change about a pledge: accept a pending one, or cancel it. The amount is fixed by the database. */
function One({ tenantId, pledge, canRecord, money }: { tenantId: string; pledge: PledgeItem; canRecord: boolean; money: (cents: bigint | string, currency: string) => string }) {
  const t = useTranslations("GivingPeople.pledges"), send = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function act(action: "accept" | "cancel") {
    setBusy(true); setError("");
    const result = await send(`/api/workspaces/${tenantId}/fundraising/${pledge.fundraisingId}/pledges/${pledge.id}`, { method: "PATCH", body: { version: pledge.version, action } });
    setBusy(false);
    if (result.ok) router.refresh(); else { setError(result.error); void readAgainIfReachable(() => router.refresh()); }
  }
  return <div className="flex flex-col gap-3">
    <p className="text-center text-sm text-muted-foreground">{pledge.due ? t("lineDue", { fundraising: pledge.fundraising, date: pledge.due }) : pledge.fundraising}</p>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-[var(--hv-field)] p-4">
      <div><dt className="text-xs text-muted-foreground">{t("pledged")}</dt><dd className="text-lg font-semibold tabular-nums">{money(pledge.amountCents, pledge.currency)}</dd></div>
      <div><dt className="text-xs text-muted-foreground">{t("given")}</dt><dd className="text-lg font-semibold tabular-nums">{money(pledge.giftedCents, pledge.currency)}</dd></div>
    </dl>
    <Button asChild variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold"><Link href={`/workspaces/${tenantId}/giving/fundraising/${pledge.fundraisingId}`} prefetch={false}>{t("openFundraising")}</Link></Button>
    {pledge.contactId && <Button asChild variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold"><Link href={`/workspaces/${tenantId}/crm/people/${pledge.contactId}`} prefetch={false}>{t("openPerson")}</Link></Button>}
    {canRecord && pledge.status === "pending" && <Button type="button" className={builderMainButton} disabled={busy} onClick={() => void act("accept")}>{t("accept")}</Button>}
    {canRecord && pledge.status !== "cancelled" && <Button type="button" variant="secondary" data-round="" className="min-h-12 rounded-full font-semibold text-destructive" disabled={busy} onClick={() => void act("cancel")}>{t("cancel")}</Button>}
  </div>;
}

function NewPledge({ tenantId, fundraisers, onSaving, onDone }: { tenantId: string; fundraisers: { id: string; title: string }[]; onSaving: (saving: boolean) => void; onDone: () => void }) {
  const t = useTranslations("GivingPeople.pledges"), router = useRouter();
  const entry = useEntrySend(), questions = useTranslations("Fundraising");
  // Closing the drawer unmounts the form: what may have been saved is read again then.
  const closing = useRef(entry.closed);
  useEffect(() => { closing.current = entry.closed; });
  useEffect(() => () => closing.current(() => router.refresh()), [router]);
  const [fundraising, setFundraising] = useState(fundraisers[0]!.id), [person, setPerson] = useState<{ id: string; label: string } | null>(null), [name, setName] = useState("");
  const choose = useRef<HTMLButtonElement>(null);
  const [amount, setAmount] = useState(""), [date, setDate] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseCents(amount);
    if (!amountCents) { setError(t("checkAmount")); return; }
    setBusy(true); onSaving(true); setError("");
    const result = await entry.send(`/api/workspaces/${tenantId}/fundraising/${fundraising}/pledges`, { amountCents, contactId: person?.id ?? null, supporterName: person ? null : name.trim() || null, expectedOn: date || null });
    setBusy(false); onSaving(false);
    if (entry.held()) return;
    if (!result.ok) { setError(result.error); return; }
    entry.renew(); router.refresh(); onDone();
  }
  return <form className={cn("flex flex-col gap-4", builderFields)} onSubmit={(event) => void save(event)}>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div className="flex flex-col gap-2 [&>div]:w-full"><Label htmlFor="pledge-fundraising">{t("fundraising")}</Label>
      <NativeSelect id="pledge-fundraising" value={fundraising} onChange={(event) => setFundraising(event.target.value)}>{fundraisers.map((item) => <NativeSelectOption key={item.id} value={item.id}>{item.title}</NativeSelectOption>)}</NativeSelect></div>
    <div className="flex min-w-0 flex-col gap-2"><Label>{t("person")}</Label>
      <PersonPicker tenantId={tenantId} value={person} onChange={setPerson}
        trigger={<Button ref={choose} type="button" variant="secondary" className="min-h-12 min-w-0 justify-start rounded-[14px] bg-[var(--hv-field)] font-normal" data-pledge-person=""><User aria-hidden="true" /><span className="truncate">{person?.label ?? t("choosePerson")}</span></Button>} />
      {person ? <Button type="button" variant="ghost" className="min-h-11 self-start" onClick={() => { setPerson(null); choose.current?.focus(); }}><X aria-hidden="true" />{t("clearPerson")}</Button> : <Input aria-label={t("orName")} placeholder={t("orName")} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} />}</div>
    <div className="flex flex-col gap-2"><Label htmlFor="pledge-amount">{t("amount")}</Label><Input id="pledge-amount" inputMode="decimal" required value={amount} onChange={(event) => setAmount(event.target.value)} /></div>
    <div className="flex flex-col gap-2"><Label htmlFor="pledge-date">{t("by")}</Label><DatePicker id="pledge-date" value={date} onChange={setDate} className="h-12 rounded-[14px] border-0 bg-[var(--hv-field)]! shadow-none" /></div>
    <Button type="submit" className={builderMainButton} disabled={busy || !amount}>{t("add")}</Button>
    <AlreadySavedQuestion asking={entry.asking} title={questions("already.pledge")} confirm={questions("recordAnother")} />
  </form>;
}
