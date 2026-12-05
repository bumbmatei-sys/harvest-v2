/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-05, approved 2026-12-01 and again on the 5 Dec 2026 ministry administration list: the shared Sheet with a header and its actions in the body. Here a right side sheet (full screen with PhoneDetailHeader on a phone) instead of the kit's bottom sheet; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useRequest } from "@/hooks/use-request";
import type { AccessGrants } from "@/lib/access-areas";
import { assignableRoles, grantsPayload, type MemberAccess } from "@/lib/member-access-ui";
import { notify } from "@/lib/toast";
import UserAvatar from "@/components/user-avatar";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { GrantRows } from "./grant-rows";

/**
 * One member's access: the role, and for a collaborator the areas they can open. Saved with the access route; the database refuses what the viewer may
 * not change (only an owner changes an admin, and a ministry keeps an owner), and that answer shows here. Owners are read-only: ownership has its own flow.
 */
export function MemberSheet({ tenantId, member, owner, onClose, onSaved }: { tenantId: string; member: MemberAccess | null; owner: boolean; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations("MembersSettings"), request = useRequest(), phone = useMediaQuery("(max-width: 1023.98px)");
  const [role, setRole] = useState(member?.role ?? "member"), [grants, setGrants] = useState<AccessGrants>(member?.grants ?? {});
  const [admins, setAdmins] = useState(member?.canManageAdmins ?? false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  // A different member opened: start from their stored access (state is kept between openings of the same sheet).
  if (member && shown !== member.userId) { setShown(member.userId); setRole(member.role); setGrants(member.grants); setAdmins(member.canManageAdmins); setError(""); }
  const locked = member?.role === "owner";
  const options = member && !(assignableRoles as readonly string[]).includes(member.role) ? [member.role, ...assignableRoles] : [...assignableRoles];
  async function save() {
    if (!member) return;
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/access`, { method: "PUT",
      body: { userId: member.userId, role, grants: grantsPayload(role, grants), canManageAdmins: role === "admin" && admins } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(t("member.saved", { name: member.name ?? member.email }), { id: "member-access" });
    onSaved(); onClose();
  }
  return <Sheet open={member !== null} onOpenChange={(open) => { if (!open) { setShown(null); onClose(); } }}>
    <SheetContent side="right" showCloseButton={!phone} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}
      className="w-full gap-0 overflow-y-auto outline-none sm:max-w-lg max-lg:pt-0" data-member-sheet="">
      {phone && <PhoneDetailHeader title="" backLabel={t("back")} onBack={onClose} />}
      {member && <>
        <SheetHeader className="flex-row items-center gap-3 max-lg:pt-1">
          <UserAvatar name={member.name ?? member.email} className="size-10 border" />
          <div className="min-w-0"><SheetTitle className="truncate">{member.name ?? member.email}</SheetTitle>
            <SheetDescription className="truncate">{member.email}</SheetDescription></div>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4 pb-4">
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {locked ? <p className="text-sm text-muted-foreground" data-owner-locked="">{t("member.ownerLocked")}</p> : <>
            <Field>
              <FieldLabel htmlFor="member-role">{t("member.role")}</FieldLabel>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger id="member-role" className="w-full max-lg:min-h-11"><SelectValue /></SelectTrigger>
                <SelectContent>{options.map((item) => <SelectItem key={item} value={item} disabled={item === "guest"}>{t(`roles.${item as "member"}`)}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            {role === "admin" && owner && <label className="flex min-h-11 items-center gap-3 text-sm"><Checkbox checked={admins} onCheckedChange={(value) => setAdmins(value === true)} />{t("manageAdmins")}</label>}
            {role === "collaborator" && <GrantRows grants={grants} onChange={setGrants} disabled={busy} />}
          </>}
        </div>
        {!locked && <SheetFooter className="mt-auto flex-row justify-end gap-2 border-t max-lg:flex-col-reverse">
          <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={onClose}>{t("cancel")}</Button>
          <Button type="button" className="min-h-11 lg:min-h-9" disabled={busy} onClick={() => void save()}>{busy && <Spinner />}{t("member.save")}</Button>
        </SheetFooter>}
      </>}
    </SheetContent>
  </Sheet>;
}
