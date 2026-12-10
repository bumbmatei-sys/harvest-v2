"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Share2 } from "lucide-react";
import { notify } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { ReferChurchDialog } from "./refer-church-dialog";

/** Opens Refer to another church. Shown only while referrals are on and the viewer's role can send; the routes still decide. */
export function ReferChurchButton({ tenantId, variant = "default" }: { tenantId: string; variant?: "default" | "outline" }) {
  const t = useTranslations("ChurchReferrals.refer"), router = useRouter();
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant={variant} size="responsive" onClick={() => setOpen(true)} data-refer-church-open=""><Share2 aria-hidden="true" />{t("open")}</Button>
    <ReferChurchDialog tenantId={tenantId} open={open} onOpenChange={(next) => { setOpen(next); if (!next) router.refresh(); }}
      onSent={() => notify.success(t("sent"), { id: "referral-sent" })} />
  </>;
}
