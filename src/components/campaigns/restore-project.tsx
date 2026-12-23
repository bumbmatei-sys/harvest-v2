/** Harvest-owned, no kit code: the shared Button on the project's archive route. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** Restore beside the "Archived" label, for owners and admins (the server refuses everyone else). */
export function RestoreProject({ tenantId, campaignId }: { tenantId: string; campaignId: string }) {
  const t = useTranslations("CampaignProject"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false);
  async function restore() {
    setBusy(true);
    const result = await request(`/api/workspaces/${tenantId}/campaigns/${campaignId}/archive`, { method: "POST", body: { archived: false } });
    setBusy(false);
    if (result.ok) router.refresh(); else notify.error(result.error);
  }
  return <Button type="button" variant="outline" size="sm" className="max-lg:min-h-11" disabled={busy} onClick={() => void restore()} data-project-restore="">{t("restore")}</Button>;
}
