"use client";
import { useEventCoverUrl } from "@/components/events/use-event-cover-url";
import { TypePicture } from "@/components/campaigns/type-picture";
import type { campaignTypes } from "@/lib/campaigns";

/**
 * The project's cover: its photo or logo from the campaign's signed cover route, or, without one, the picture of its type. The photo sits on the muted
 * surface token with a theme border, so it has no light edge in a dark theme while it loads or if it fails.
 */
export function CampaignCover({ tenantId, campaignId, type, coverFileId, alt }: { tenantId: string; campaignId: string; type: typeof campaignTypes[number]; coverFileId: string | null; alt: string }) {
  const cover = useEventCoverUrl(`/api/workspaces/${tenantId}/campaigns/${campaignId}`, coverFileId);
  return <div data-slot="campaign-cover" className={coverFileId ? "aspect-[3/1] max-h-64 w-full overflow-hidden rounded-xl border bg-muted" : "h-[108px] max-h-28 w-full overflow-hidden rounded-xl border bg-muted"}>
    {!coverFileId ? <TypePicture type={type} className="size-full" />
      // eslint-disable-next-line @next/next/no-img-element -- a short-lived signed storage address, not a static asset
      : cover.url && <img src={cover.url} alt={alt} onError={cover.failed} className="size-full object-cover" />}
  </div>;
}
