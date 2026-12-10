"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Ellipsis, Flag } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { isPending, recipientCanReport, type ReferralState } from "@/lib/church-referral-ui";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ReferralAcceptDialog } from "./referral-accept-dialog";

/**
 * The receiving liaison's controls for one referral: Accept (with the Add to my CRM choice), Decline and Report spam, each asking first. Shown by state
 * only; the referral route checks the liaison, the state and the version, and a declined referral can no longer be opened by this church.
 */
export function ReferralActions({ tenantId, id, state, version, sendingName = null, layout, after }: {
  tenantId: string; id: string; state: ReferralState; version: number; sendingName?: string | null; layout: "row" | "page"; /** Where to go after a decline (the record can no longer be opened). */ after?: string;
}) {
  const t = useTranslations("ChurchReferrals.actions"), request = useRequest(), router = useRouter();
  const [accepting, setAccepting] = useState(false), [confirm, setConfirm] = useState<"decline" | "spam" | null>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const path = `/api/workspaces/${tenantId}/church-referrals/${id}`;
  const pending = isPending(state), report = recipientCanReport(state);
  if (!pending && !report) return null;
  async function accept(addToCrm: boolean) {
    const result = await request(path, { method: "PATCH", body: { action: "accept", version, addToCrm } });
    if (!result.ok) return result.error;
    notify.success(t(addToCrm ? "acceptedAdded" : "accepted"), { id: "referral-decision" });
    router.refresh();
    return null;
  }
  const spam = <Button type="button" variant="outline" className="max-lg:min-h-11" onClick={() => setConfirm("spam")} data-referral-spam=""><Flag aria-hidden="true" />{t("spam")}</Button>;
  return <div className="flex flex-wrap items-center gap-2" data-referral-actions="">
    {pending && <>
      <Button type="button" size={layout === "row" ? "sm" : "default"} className="max-lg:min-h-11" onClick={() => setAccepting(true)} data-referral-accept-open="">{t("accept")}</Button>
      <Button type="button" variant="outline" size={layout === "row" ? "sm" : "default"} className="max-lg:min-h-11" onClick={() => setConfirm("decline")} data-referral-decline="">{t("decline")}</Button>
    </>}
    {report && (layout === "page" ? spam : <DropdownMenu>
      <DropdownMenuTrigger asChild><Button ref={menuRef} type="button" variant="ghost" size="icon-responsive" aria-label={t("more")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48"><DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setConfirm("spam")} data-referral-spam=""><Flag aria-hidden="true" />{t("spam")}</DropdownMenuItem></DropdownMenuContent>
    </DropdownMenu>)}
    <ReferralAcceptDialog open={accepting} onOpenChange={setAccepting} sendingName={sendingName} onAccept={accept} />
    <ConfirmDialog open={confirm !== null} onOpenChange={(next) => { if (!next) setConfirm(null); }} returnFocusRef={layout === "row" ? menuRef : undefined}
      title={t(confirm === "spam" ? "spamTitle" : "declineTitle")} description={t(confirm === "spam" ? "spamBody" : "declineBody")}
      cancelLabel={t("keep")} confirmLabel={t(confirm === "spam" ? "spamConfirm" : "declineConfirm")}
      onConfirm={async () => {
        const kind = confirm;
        const result = await request(path, { method: "PATCH", body: kind === "spam" ? { action: "spam" } : { action: "decline", version } });
        if (!result.ok) return result.error;
        notify.success(t(kind === "spam" ? "reported" : "declined"), { id: "referral-decision" });
        if (kind === "decline" && after) router.push(after); else router.refresh();
      }} />
  </div>;
}
