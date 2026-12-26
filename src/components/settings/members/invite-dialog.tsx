/** Derived from Shadcn UI Kit item dashboard-modal4 (premium), registry retrieved 2026-12-04, approved 2026-12-04 and again on the 5 Dec 2026 ministry administration list: a dialog with an email field, a role Select and an Invite button over the access list. Kit layout and markup, rewritten for Harvest data (no formisch or valibot); local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { phoneFormDialog } from "@/lib/phone-form";
import type { AccessGrants } from "@/lib/access-areas";
import { assignableRoles, grantsPayload, inviteLink, type AssignableRole } from "@/lib/member-access-ui";
import { notify } from "@/lib/toast";
import { useRequest } from "@/hooks/use-request";
import { useFormLayout } from "@/hooks/use-form-layout";
import { useMediaQuery } from "@/hooks/use-media-query";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { GrantRows } from "./grant-rows";

/**
 * Invite someone by email with a role and, for a collaborator, the areas they can open. Nothing is added until they accept; invitation email is not
 * sent yet, so the toast says so. When the invitation route returns a one-time accept link on the app's origin, the toast offers Copy link.
 */
export function InviteDialog({ tenantId, open, owner, onOpenChange, onInvited, start }: { /** Someone asked again: their address and role, filled in. Give the dialog a key per person so it starts from these. */ start?: { email: string; role: AssignableRole; grants?: AccessGrants }; tenantId: string; open: boolean; owner: boolean; onOpenChange: (open: boolean) => void; onInvited: () => void }) {
  const t = useTranslations("MembersSettings"), request = useRequest(), phone = useFormLayout(open, useMediaQuery("(max-width: 1023.98px)"));
  const [email, setEmail] = useState(start?.email ?? ""), [role, setRole] = useState<AssignableRole>(start?.role ?? "member"), [grants, setGrants] = useState<AccessGrants>(start?.grants ?? {});
  const [admins, setAdmins] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [invalid, setInvalid] = useState(false);
  function reset() { setEmail(""); setRole("member"); setGrants({}); setAdmins(false); setError(""); setInvalid(false); }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setInvalid(true); return; }
    setBusy(true); setError("");
    const result = await request<unknown>(`/api/workspaces/${tenantId}/invitations`, { method: "POST",
      body: { email: value, role, grants: grantsPayload(role, grants), canManageAdmins: role === "admin" && owner && admins } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    // Checks the returned link against the page's own origin (a check, not a link built from the request host: links come from the server).
    const link = inviteLink(result.data, new URL(document.baseURI).origin);
    const copy = link ? { label: t("invite.copyLink"), onClick: () => { void navigator.clipboard?.writeText(link).then(() => notify.success(t("invite.copied"), { id: "member-invite-copy" })); } } : undefined;
    notify.success(t("invite.created", { email: value }), { id: "member-invite", description: link ? undefined : t("invite.notSent"), action: copy });
    reset(); onOpenChange(false); onInvited();
  }
  const form = (
    <form id="member-invite" onSubmit={submit} className="flex flex-col gap-4" noValidate>
      {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Field className="flex-1" data-invalid={invalid || undefined}>
          <FieldLabel htmlFor="invite-email" className="sr-only">{t("invite.email")}</FieldLabel>
          <Input id="invite-email" type="email" autoComplete="off" placeholder={t("invite.email")} value={email} aria-invalid={invalid || undefined}
            onChange={(event) => { setEmail(event.target.value); setInvalid(false); }} className="max-lg:min-h-11" />
          {invalid && <FieldError errors={[{ message: t("invite.emailInvalid") }]} />}
        </Field>
        <Select value={role} onValueChange={(value) => setRole(value as AssignableRole)}>
          <SelectTrigger aria-label={t("invite.role")} className="w-full max-lg:min-h-11 sm:w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{assignableRoles.map((item) => <SelectItem key={item} value={item}>{t(`roles.${item}`)}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {role === "admin" && owner && <label className="flex min-h-11 items-center gap-3 text-sm"><Checkbox checked={admins} onCheckedChange={(value) => setAdmins(value === true)} />{t("manageAdmins")}</label>}
      {role === "collaborator" && <GrantRows grants={grants} onChange={setGrants} disabled={busy} />}
    </form>
  );
  // A phone gets the bottom sheet of the reference ("Invite a member"); from 1024px the existing centred dialog.
  if (phone) return <PhoneSheet open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
    <PhoneSheetContent title={t("invite.title")} closeLabel={t("cancel")} busy={busy} data-invite-dialog="">
      {form}
      <Button type="submit" form="member-invite" className="mt-4 min-h-11 w-full" disabled={busy}>{busy && <Spinner />}{t("invite.submit")}</Button>
    </PhoneSheetContent>
  </PhoneSheet>;
  return <Dialog open={open} onOpenChange={(next) => { if (!next) reset(); onOpenChange(next); }}>
    <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-lg", phoneFormDialog)} data-invite-dialog="">
      <DialogHeader><DialogTitle>{t("invite.title")}</DialogTitle><DialogDescription className="sr-only">{t("invite.title")}</DialogDescription></DialogHeader>
      {form}
      <DialogFooter>
        <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
        <Button type="submit" form="member-invite" className="min-h-11 lg:min-h-9" disabled={busy}>{busy && <Spinner />}{t("invite.submit")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
