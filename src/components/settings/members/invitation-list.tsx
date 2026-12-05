/** Derived from Shadcn UI Kit item list-block18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): a pending invitations list of divided Item rows (letter avatar, email, role and a dated line, expired in the destructive colour) with Revoke at the row end. Kit layout and markup, rewritten for Harvest data; no Resend (invitation email is off) and no inline invite field (Invite has its own dialog); local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRequest } from "@/hooks/use-request";
import type { Invitation } from "@/lib/member-access-ui";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";

/** Open invitations with their role and expiry date; Revoke asks first. Nothing here sends anything. */
export function InvitationList({ tenantId, invitations, onChanged }: { tenantId: string; invitations: readonly (Invitation & { expired: boolean })[]; onChanged: () => void }) {
  const t = useTranslations("MembersSettings"), format = useFormatter(), request = useRequest();
  const [revoking, setRevoking] = useState<(Invitation & { expired: boolean }) | null>(null);
  if (invitations.length === 0) return null;
  return <section aria-labelledby="member-invitations" className="space-y-2" data-invitations="">
    <h3 id="member-invitations" className="text-sm font-semibold">{t("invitations.title")}</h3>
    <ItemGroup className="gap-0 rounded-xl border px-4 has-data-[size=sm]:gap-0">
      {invitations.map((invitation) => <Item key={invitation.id} role="listitem" size="sm" className="rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0" data-invitation={invitation.email}>
        <ItemMedia><Avatar className="border"><AvatarFallback className="uppercase">{invitation.email[0]}</AvatarFallback></Avatar></ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full truncate">{invitation.email}</ItemTitle>
          <ItemDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span>{t(`roles.${invitation.role as "member"}`)}</span>
            <span className={cn("whitespace-nowrap", invitation.expired && "text-destructive")}>
              {t(invitation.expired ? "invitations.expiredOn" : "invitations.expiresOn", { date: format.dateTime(new Date(invitation.expiresAt), { day: "numeric", month: "short" }) })}</span>
          </ItemDescription>
        </ItemContent>
        <ItemActions className="gap-1">
          <Badge variant="outline" className="max-sm:hidden">{t(invitation.expired ? "invitations.expired" : "invitations.pending")}</Badge>
          <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("invitations.revoke", { email: invitation.email })} onClick={() => setRevoking(invitation)}><X aria-hidden="true" /></Button>
        </ItemActions>
      </Item>)}
    </ItemGroup>
    <ConfirmDialog open={revoking !== null} onOpenChange={(open) => { if (!open) setRevoking(null); }} title={t("invitations.revokeTitle")}
      description={revoking ? t("invitations.revokeBody", { email: revoking.email }) : ""} cancelLabel={t("cancel")} confirmLabel={t("invitations.revokeConfirm")}
      onConfirm={async () => {
        if (!revoking) return;
        const result = await request(`/api/workspaces/${tenantId}/invitations/${revoking.id}`, { method: "DELETE" });
        if (!result.ok) return result.error;
        notify.success(t("invitations.revoked"), { id: "member-revoke" });
        onChanged();
      }} />
  </section>;
}
