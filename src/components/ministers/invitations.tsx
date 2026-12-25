"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Ellipsis, Send } from "lucide-react";

import { ResponsivePanel } from "@/components/responsive-panel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InvitePerson } from "@/components/volunteers/invite-person";
import type { Serving } from "@/lib/serving-teams";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { payTerms, travelTerms } from "@/lib/inquiries";
import type { ReceivedInvitation, SendOutcome, SentInvitation } from "@/lib/inquiries";
import { ministerReportReasons } from "@/lib/minister-search";
import { notify } from "@/lib/toast";

type Detail = Pick<SentInvitation, "role" | "message" | "startsOn" | "endsOn" | "online" | "place" | "travel" | "pay" | "status" | "reply">;
const json = (body: unknown, method = "POST") => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** What was asked: the role, the words, and only the facts that were filled in. */
function Body({ item }: { item: Detail }) {
  const t = useTranslations("Inquiries"), locale = useLocale();
  const day = (value: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
  const facts = [item.role, item.startsOn && (item.endsOn && item.endsOn !== item.startsOn ? `${day(item.startsOn)} – ${day(item.endsOn)}` : day(item.startsOn)), item.place, item.online && t("online"), item.travel && t(`travelTerms.${item.travel}`), item.pay && t(`payTerms.${item.pay}`)].filter(Boolean);
  return <div className="space-y-2 text-sm">
    {facts.length > 0 && <p className="text-muted-foreground">{facts.join(" · ")}</p>}
    <p className="whitespace-pre-line break-words">{item.message}</p>
    {item.reply && <p className="rounded-lg bg-muted px-3 py-2 whitespace-pre-line break-words">{item.reply}</p>}
  </div>;
}

const blank = { role: "", message: "", startsOn: "", endsOn: "", place: "", online: false, travel: "" as SentInvitation["travel"], pay: "" as SentInvitation["pay"] };

/**
 * A ministry's invitation to one minister: what was already sent, and a new one, checked before it goes. Shows nothing when the server says this
 * viewer may not invite (not a verified church, or not its owner or admin). Nothing is emailed: the minister finds it in their account.
 */
export function InvitePanel({ base, ministerId, ministerName, serving }: { base: string; ministerId: string; ministerName: string; /** For a viewer who may invite people to serve. */ serving?: Serving }) {
  const t = useTranslations("Inquiries"), locale = useLocale();
  const url = `${base}/${ministerId}/invitation`, steps = useTranslations("NextStep.actions"), [teaming, setTeaming] = useState(false);
  const [items, setItems] = useState<SentInvitation[] | null>(null), [open, setOpen] = useState(false), [review, setReview] = useState(false);
  const [form, setForm] = useState(blank), [busy, setBusy] = useState(false), [problem, setProblem] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(url, { cache: "no-store" }).catch(() => null);
    setItems(response?.ok ? (await response.json() as { items: SentInvitation[] }).items : null);
  }, [url]);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  if (!items) return null;
  const latest = items[0];

  const body = () => ({ role: form.role.trim(), message: form.message.trim(), startsOn: form.startsOn || null, endsOn: form.startsOn ? form.endsOn || null : null, place: form.place.trim(), online: form.online, travel: form.travel, pay: form.pay });
  async function send() {
    setBusy(true); setProblem("");
    const response = await fetch(url, json(body())).catch(() => null);
    setBusy(false);
    if (!response?.ok) { setProblem(response?.status === 429 ? t("limited") : t("failed")); return; }
    const { outcome } = await response.json() as { outcome: SendOutcome };
    if (outcome === "unavailable") { setProblem(t("unavailable")); return; }
    if (outcome === "wait") { setOpen(false); void load(); return; }
    setOpen(false); setReview(false); setForm(blank); notify.success(t("sent")); void load();
  }
  async function withdraw() {
    const response = await fetch(url, { method: "DELETE" }).catch(() => null);
    if (!response?.ok) notify.error(t("failed"));
    void load();
  }
  const input = (id: "role" | "place", label: string, max: number) => <Field><FieldLabel htmlFor={`invite-${id}`}>{label}</FieldLabel>
    <Input id={`invite-${id}`} className="min-h-11" maxLength={max} value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value })} /></Field>;
  const date = (id: "startsOn" | "endsOn", label: string) => <Field><FieldLabel htmlFor={`invite-${id}`}>{label}</FieldLabel>
    <Input id={`invite-${id}`} type="date" className="min-h-11" min={id === "endsOn" ? form.startsOn : undefined} value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value })} /></Field>;

  const terms = (id: "travel" | "pay", options: readonly string[]) => <Field><FieldLabel htmlFor={`invite-${id}`}>{t(id)}</FieldLabel>
    <NativeSelect id={`invite-${id}`} className="min-h-11" value={form[id]} onChange={(event) => setForm({ ...form, [id]: event.target.value } as typeof blank)}>
      <NativeSelectOption value="">{t("notSaid")}</NativeSelectOption>{options.map((value) => <NativeSelectOption key={value} value={value}>{t(`${id}Terms.${value}` as never)}</NativeSelectOption>)}
    </NativeSelect></Field>;

  return <section className="space-y-3" aria-label={t("invitation")} data-invite="">
    {latest && <Card className="gap-3 px-4 py-4">
      <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-medium">{t("invitation")}</h3><Badge variant="secondary">{t(`statuses.${latest.status}`)}</Badge></div>
      <Body item={latest} />
      {latest.status === "sent" && <Button type="button" variant="outline" className="min-h-11" onClick={() => void withdraw()}>{t("withdraw")}</Button>}
      {/* They agreed to talk; a role on a team is a second invitation, which staff sends and they accept. */}
      {latest.status === "accepted" && serving && <Button type="button" className="min-h-11 lg:self-start" data-invite-team="" onClick={() => setTeaming(true)}>{steps("inviteToTeam")}</Button>}
    </Card>}
    {latest?.againFrom ? <p className="text-sm text-muted-foreground" data-invite-wait="">{t("againFrom", { date: new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(latest.againFrom)) })}</p>
      : latest?.status !== "sent" && <Button type="button" variant={latest ? "outline" : "default"} className="min-h-11 w-full lg:w-auto" onClick={() => { setProblem(""); setReview(false); setOpen(true); }}>
      <Send aria-hidden="true" />{t(latest ? "inviteAgain" : "invite")}</Button>}
    {teaming && latest && serving && <InvitePerson tenantId={serving.tenantId} link={serving.link} inquiryId={latest.id} person={ministerName} pickProject={false} onClose={() => setTeaming(false)} />}
    <ResponsivePanel open={open} onOpenChange={setOpen} title={review ? t("check") : t("invite")} name="data-invite-form">
      {problem && <Alert variant="destructive" role="alert" className="mb-4"><AlertDescription>{problem}</AlertDescription></Alert>}
      {review ? <div className="space-y-4">
        <p className="text-sm font-medium">{ministerName}</p>
        <Body item={{ ...body(), status: "sent", reply: "" }} />
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setReview(false)}>{t("edit")}</Button>
          <Button type="button" className="min-h-11" disabled={busy} onClick={() => void send()}>{t("send")}</Button>
        </div>
      </div> : <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); setProblem(""); setReview(true); }}>
        {input("role", t("role"), 80)}
        <Field><FieldLabel htmlFor="invite-message">{t("message")}</FieldLabel>
          <Textarea id="invite-message" rows={4} required maxLength={1000} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">{date("startsOn", t("from"))}{date("endsOn", t("to"))}</div>
        {input("place", t("place"), 120)}
        {terms("travel", travelTerms)}
        {terms("pay", payTerms)}
        <label htmlFor="invite-online" className="flex min-h-11 items-center gap-3 text-sm"><Checkbox id="invite-online" checked={form.online} onCheckedChange={(on) => setForm({ ...form, online: on === true })} />{t("online")}</label>
        <Button type="submit" className="min-h-11" disabled={!form.message.trim()}>{t("continue")}</Button>
      </form>}
    </ResponsivePanel>
  </section>;
}

/** The invitations that reached the person's minister profile. Accepting only says yes: nothing is assigned and no contact is shared. */
export function ReceivedInvitations() {
  const t = useTranslations("Inquiries"), reports = useTranslations("Ministers");
  const [items, setItems] = useState<ReceivedInvitation[]>([]), [replies, setReplies] = useState<Record<string, string>>({});
  const [reporting, setReporting] = useState<string | null>(null), [reason, setReason] = useState<string>(ministerReportReasons[0]);

  const load = useCallback(async () => {
    const response = await fetch("/api/account/inquiries", { cache: "no-store" }).catch(() => null);
    if (response?.ok) setItems((await response.json() as { received: ReceivedInvitation[] }).received);
  }, []);
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer); }, [load]);
  async function act(id: string, action: "accept" | "decline" | "block" | "report", extra: { reply?: string; reason?: string } = {}) {
    const response = await fetch(`/api/account/inquiries/${id}`, json({ action, ...extra })).catch(() => null);
    if (!response?.ok) { notify.error(t(response?.status === 409 ? "closed" : "failed")); await load(); return false; }
    await load();
    return true;
  }
  if (!items.length) return null;

  return <section className="space-y-3" aria-label={t("invitations")} data-invitations="">
    <h2 className="text-sm font-medium text-muted-foreground">{t("invitations")}</h2>
    {items.map((item) => <Card key={item.id} className="gap-3 px-4 py-4" data-invitation="">
      <div className="flex items-center gap-2">
        <h3 className="min-w-0 flex-1 truncate font-medium">{item.name}</h3>
        {item.status !== "sent" && <Badge variant="secondary">{t(`statuses.${item.status}`)}</Badge>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("actions", { name: item.name })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-11" disabled={item.reported} onSelect={() => setReporting(item.id)}>{t(item.reported ? "reportedAlready" : "report")}</DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => void act(item.id, "block")}>{t("block")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Body item={item} />
      {item.status === "sent" && <>
        <Textarea aria-label={t("reply")} placeholder={t("reply")} rows={2} maxLength={1000} value={replies[item.id] ?? ""} onChange={(event) => setReplies({ ...replies, [item.id]: event.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void act(item.id, "decline", { reply: replies[item.id]?.trim() ?? "" })}>{t("decline")}</Button>
          <Button type="button" className="min-h-11" onClick={() => void act(item.id, "accept", { reply: replies[item.id]?.trim() ?? "" })}>{t("accept")}</Button>
        </div>
      </>}
    </Card>)}
    <ResponsivePanel open={reporting !== null} onOpenChange={(open) => { if (!open) setReporting(null); }} title={t("report")} name="data-invitation-report">
      <form className="flex flex-col gap-4" onSubmit={async (event) => { event.preventDefault(); if (await act(reporting!, "report", { reason })) { setReporting(null); notify.success(reports("reported")); } }}>
        <Field><FieldLabel htmlFor="invitation-reason">{reports("reason")}</FieldLabel>
          <NativeSelect id="invitation-reason" className="min-h-11" value={reason} onChange={(event) => setReason(event.target.value)}>
            {ministerReportReasons.map((value) => <NativeSelectOption key={value} value={value}>{reports(`reasons.${value}`)}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Button type="submit" className="min-h-11">{reports("send")}</Button>
      </form>
    </ResponsivePanel>
  </section>;
}
