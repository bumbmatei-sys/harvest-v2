"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { GeneralGiftDialog } from "@/components/fundraising/giving-dialogs";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";

/** Record gift: the Gifts screen's own form (`GeneralGiftDialog`, the same `POST .../giving/gifts` call), opened here without leaving the page. */
export function QuickGift({ tenantId, person, onClose }: { tenantId: string; /** The person page's Record gift fills the donor in. */ person?: { id: string; label: string }; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest(), router = useRouter();
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[] | null>(null);
  useEffect(() => {
    let live = true;
    // The campaign picker is optional: a member without campaigns:read, or a failed read, simply has no campaigns to pick.
    void request<{ campaigns: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/campaigns`, { method: "GET" }).then((result) => { if (live) setCampaigns(result.ok ? result.data.campaigns.map(({ id, name }) => ({ id, name })) : []); });
    return () => { live = false; };
  }, [request, tenantId]);
  if (!campaigns) return null;
  return <GeneralGiftDialog endpoint={`/api/workspaces/${tenantId}/giving`} tenantId={tenantId} campaigns={campaigns} defaults={person ? { person } : undefined} submitClassName="bg-foreground text-background font-semibold hover:bg-foreground/90 disabled:opacity-40" open onOpenChange={(open) => { if (!open) onClose(); }}
    onSaved={() => { notify.success(t("giftSaved")); onClose(); router.refresh(); }} />;
}
