/** Derived from Shadcn UI Kit item dashboard-modal12 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens), reuse approved 2026-12-10 (HC-18 referral screens; no new kit item). Same composition as ministry-invitation-accept.tsx. Local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { UserRoundPlusIcon } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";

/**
 * Accepting a referral asks whether to add the person to this ministry's CRM: the server copies the contact only inside the acceptance itself
 * (source "Referral from [Sending church]" with the referral purpose), so both answers accept and the choice cannot be made later.
 */
export function ReferralAcceptDialog({ open, onOpenChange, sendingName, onAccept }: {
  open: boolean; onOpenChange: (open: boolean) => void; sendingName: string | null; onAccept: (addToCrm: boolean) => Promise<string | null>;
}) {
  const t = useTranslations("ChurchReferrals.accept");
  const [busy, setBusy] = useState<"crm" | "only" | null>(null), [error, setError] = useState<string | null>(null);
  async function accept(addToCrm: boolean) {
    setBusy(addToCrm ? "crm" : "only"); setError(null);
    const failed = await onAccept(addToCrm);
    setBusy(null);
    if (failed) setError(failed); else onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) { setError(null); onOpenChange(next); } }}>
      <DialogContent data-referral-accept-dialog="">
        <DialogHeader className="items-center text-center">
          <span className="bg-muted mb-2 flex size-10 items-center justify-center rounded-full">
            <UserRoundPlusIcon
              className="text-muted-foreground size-5"
              aria-hidden="true"
            />
          </span>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>
            {sendingName ? t("body", { name: sendingName }) : t("bodyUnnamed")}
          </DialogDescription>
        </DialogHeader>
        {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
        <DialogFooter className="sm:flex-col sm:space-x-0 gap-2">
          <Button className="min-h-11 w-full" disabled={busy !== null} onClick={() => void accept(true)} data-referral-accept="crm">
            {busy === "crm" && <Spinner decorative size="sm" />}{t("addToCrm")}
          </Button>
          <Button variant="outline" className="min-h-11 w-full" disabled={busy !== null} onClick={() => void accept(false)} data-referral-accept="only">
            {busy === "only" && <Spinner decorative size="sm" />}{t("acceptOnly")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
