/** Harvest-owned composition, no kit code of its own: the shared phone form Dialog, Field, Input, NativeSelect, Checkbox rows, and PersonRow with a row menu for the team's invitations. Notes: docs/ui-sources.md. */
"use client";
import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Copy, Ellipsis, Mail, Send, X } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { dayDate, addDays, type Roster } from "@/lib/volunteer-roster-ui";
import { SERVING_INVITATION_LIVE_DELIVERY } from "@/lib/serving-delivery";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { FormFrame } from "./form-frame";
import { PersonRow } from "./people";
import type { RosterContext } from "./volunteers-screen";

type Invitation = { id: string; state: "pending" | "accepted" | "notAccepted"; email?: string | null; name?: string; canResend?: boolean; createdAt: string; againFrom?: string; /** Said yes, but these invited shifts were full. */ full?: { title: string; startsAt: string }[] };

/** The team header's Invite button; the dialog and list are TeamInvitations. */
export function InviteButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("Volunteers.invite");
  return <Button type="button" size="sm" variant="outline" className="rounded-full max-lg:min-h-11" data-team-invite="" onClick={onClick}><Mail aria-hidden="true" />{t("open")}</Button>;
}

/** Invite someone to a team by address or pick a member; they see it in Harvest and nothing changes until they accept. */
export function TeamInvitations({ context, roleId, open, onOpenChange }: { context: RosterContext; roleId: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("Volunteers.invite"), format = useFormatter(), request = useRequest();
  const api = `/api/workspaces/${context.tenantId}/volunteers/invitations`;
  const [rows, setRows] = useState<Invitation[]>([]);
  const [shared, setShared] = useState(false), [slots, setSlots] = useState<Roster["slots"]>([]);
  const [email, setEmail] = useState(""), [member, setMember] = useState(""), [shifts, setShifts] = useState<string[]>([]), [invalid, setInvalid] = useState(false), [busy, setBusy] = useState(false);

  // Read again after every change.
  const [version, setVersion] = useState(0);
  const load = () => setVersion((current) => current + 1);
  useEffect(() => {
    let current = true;
    void request<Invitation[]>(`${api}?roleId=${roleId}`, { method: "GET" }).then((result) => { if (current && result.ok) setRows(result.data); });
    return () => { current = false; };
  }, [api, roleId, request, version]);

  const invited = new Set((context.roster.volunteers ?? []).filter((volunteer) => volunteer.invited).map((volunteer) => volunteer.userId));
  const members = Object.entries(context.names.users).filter(([userId]) => userId !== context.me && !invited.has(userId)).sort((a, b) => a[1].localeCompare(b[1]));
  // The shifts to offer are the coming ones, not only those of the week the page shows.
  useEffect(() => {
    if (!open) return;
    let current = true;
    void request<Roster>(`/api/workspaces/${context.tenantId}/volunteers?from=${context.today}&to=${addDays(context.today, 90)}`, { method: "GET" }).then((result) => { if (current && result.ok) setSlots(result.data.slots); });
    return () => { current = false; };
  }, [open, context.tenantId, context.today, request]);
  const coming = slots.filter((slot) => slot.roleId === roleId && slot.serviceDate >= context.today && !slot.cancelledAt).sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 20);
  // Where the invited person finds it. It carries no token: they see the invitation only when signed in with that address.
  const link = context.servingUrl;
  async function copy() {
    try { await navigator.clipboard.writeText(link); notify.success(t("copied")); } catch { notify.error(t("copyFailed")); }
  }
  const close = () => { onOpenChange(false); setShared(false); setEmail(""); setMember(""); setShifts([]); setInvalid(false); };

  const day = (value: string) => format.dateTime(new Date(value), { day: "numeric", month: "short", timeZone: context.timeZone });
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const address = email.trim();
    if (!member && !/^\S+@\S+\.\S+$/.test(address)) { setInvalid(true); return; }
    setBusy(true);
    const result = await request(api, { method: "POST", body: { roleId, ...(member ? { userId: member } : { email: address }), slotIds: shifts } });
    setBusy(false);
    if (!result.ok) { notify.error(result.details?.againFrom ? t("againFrom", { date: day(String(result.details.againFrom)) }) : result.error); return; }
    load();
    if (SERVING_INVITATION_LIVE_DELIVERY) { notify.success(t("sent")); close(); return; }
    setShared(true);
  }
  async function change(action: "resend" | "withdraw", id: string) {
    const result = await request(api, { method: "PUT", body: { action, id } });
    if (!result.ok) notify.error(result.error); else notify.success(t(action === "resend" ? "sent" : "withdrawn"));
    load();
  }

  // Accepted people are in the team's own list above.
  const waiting = rows.filter((row) => row.state !== "accepted" || row.full);
  return <>
    {waiting.length > 0 && <div className="space-y-1 pt-3" data-team-invitations="">
      <h3 className="text-sm font-semibold">{t("title")}</h3>
      <ul className="divide-y">{waiting.map((row) => {
        const who = row.name || row.email || format.dateTime(new Date(row.createdAt), { day: "numeric", month: "short" });
        return <li key={row.id}><PersonRow name={who} mark={row.name || row.email ? undefined : <Mail aria-hidden="true" className="size-4" />}
          note={(row.full || row.againFrom) && <>
            {row.full && <span className="block text-xs text-muted-foreground" data-invite-full="">{t("shiftFull", { shift: row.full.map((slot) => `${slot.title}, ${day(slot.startsAt)}`).join("; ") })}</span>}
            {row.againFrom && <span className="block text-xs text-muted-foreground" data-invite-wait="">{t("againFrom", { date: day(row.againFrom) })}</span>}</>}>
          {row.state === "accepted" ? <StatusBadge tone="success" label={t(row.state)} className="ms-auto shrink-0" /> : <Badge variant={row.state === "pending" ? "secondary" : "outline"} className="ms-auto shrink-0">{t(row.state)}</Badge>}
          {row.state === "pending" && <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("actions", { name: who })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {!SERVING_INVITATION_LIVE_DELIVERY && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void copy()}><Copy aria-hidden="true" />{t("copyLink")}</DropdownMenuItem>}
              {SERVING_INVITATION_LIVE_DELIVERY && row.canResend && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void change("resend", row.id)}><Send aria-hidden="true" />{t("resend")}</DropdownMenuItem>}
              <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void change("withdraw", row.id)}><X aria-hidden="true" />{t("withdraw")}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </PersonRow></li>;
      })}</ul>
    </div>}
    <FormFrame open={open} onOpenChange={(next) => { if (!next) close(); }} title={t("open")} className="sm:max-w-md" data-invite-dialog="">
        {shared ? <div className="space-y-4" data-invite-shared="">
          <p className="text-sm">{t("invited")}</p>
          <p className="text-sm text-muted-foreground">{t("shareNote")}</p>
          <div className="flex items-center gap-2"><Input readOnly aria-label={t("link")} value={link} className="min-h-11 lg:min-h-9" onFocus={(event) => event.currentTarget.select()} /><CopyButton value={link} label={t("copyLink")} /></div>
          <DialogFooter><Button type="button" className="min-h-11 lg:min-h-9" onClick={close}>{t("done")}</Button></DialogFooter>
        </div> : <form onSubmit={(event) => void send(event)} noValidate className="space-y-6">
          <FieldGroup className="gap-5">
            {!member && <Field data-invalid={invalid ? true : undefined}>
              <FieldLabel htmlFor="invite-email">{t("email")}</FieldLabel>
              <Input id="invite-email" type="email" inputMode="email" autoComplete="off" maxLength={254} className="min-h-11 lg:min-h-9" value={email} aria-invalid={invalid ? true : undefined}
                onChange={(event) => { setEmail(event.target.value); setInvalid(false); }} />
              {invalid && <FieldError>{t("badEmail")}</FieldError>}
            </Field>}
            {members.length > 0 && !email && <Field>
              <FieldLabel htmlFor="invite-member">{t(member ? "memberChosen" : "member")}</FieldLabel>
              <NativeSelect id="invite-member" className="max-lg:min-h-11" value={member} onChange={(event) => { setMember(event.target.value); setInvalid(false); }}>
                <NativeSelectOption value="">{t("noMember")}</NativeSelectOption>
                {members.map(([userId, name]) => <NativeSelectOption key={userId} value={userId}>{name}</NativeSelectOption>)}
              </NativeSelect>
            </Field>}
            {coming.length > 0 && <fieldset><legend className="mb-1 text-sm font-medium">{t("shifts")}</legend>
              {coming.map((slot) => <Label key={slot.id} htmlFor={`invite-${slot.id}`} className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
                <Checkbox className="relative after:absolute after:-inset-3.5" id={`invite-${slot.id}`} checked={shifts.includes(slot.id)} onCheckedChange={(checked) => setShifts((current) => checked === true ? [...current, slot.id] : current.filter((id) => id !== slot.id))} />
                <span className="min-w-0 flex-1 truncate">{slot.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{format.dateTime(printableDay(dayDate(slot.serviceDate)), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" })}</span>
              </Label>)}
            </fieldset>}
          </FieldGroup>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={close}>{t("cancel")}</Button>
            <Button type="submit" className="min-h-11 lg:min-h-9" disabled={busy}>{t(SERVING_INVITATION_LIVE_DELIVERY ? "send" : "open")}</Button>
          </DialogFooter>
        </form>}
    </FormFrame>
  </>;
}
