/** Harvest-owned since the founder review of 3 Dec 2026 (the social-media-post3 menu card was replaced): each draft is a PhonePostCard (social-media-post2). Notes: docs/ui-sources.md. */
"use client";

import { FileTextIcon } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { PlatformLogo } from "@/components/social/platform-logo";
import { cardWhen, PhonePostCard } from "@/components/social/phone/phone-post-card";
import type { ConnectionView, DraftSummary } from "@/lib/social/api";
import { platformLabels } from "@/lib/social/labels";

/**
 * Draft cards (prototype "Pick up a draft" and All drafts): date and time, the Draft tag, the text and the platform marks; the whole card opens the
 * draft in the composer. `limit` shows the first few (the Publish page's three).
 */
export function PhoneDraftList({ tenantId, drafts, connections, zone, limit }: {
  tenantId: string; drafts: readonly DraftSummary[]; connections: readonly ConnectionView[]; zone: string; limit?: number;
}) {
  const t = useTranslations("SocialPublish.drafts"), phone = useTranslations("SocialPhone.queue"), locale = useLocale();
  if (drafts.length === 0) return <EmptyState icon={FileTextIcon} title={t("empty")} size="compact" action={<Button asChild size="responsive"><Link href={`/workspaces/${tenantId}/social/compose`} prefetch={false}>{t("write")}</Link></Button>} />;
  const platformsOf = (draft: DraftSummary) => draft.connectionIds.flatMap((id) => { const connection = connections.find((item) => item.id === id); return connection ? [connection.platform] : []; });
  const days = { today: phone("today"), yesterday: phone("yesterday"), tomorrow: phone("tomorrow") };
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0" data-testid="drafts-list">
      {drafts.slice(0, limit ?? drafts.length).map((draft) => {
        const platforms = platformsOf(draft);
        return (
          <li key={draft.id} data-testid="draft-item">
            <PhonePostCard testId="draft-card" kind="draft" when={cardWhen(draft.updatedAt, zone, locale, days)} badge={<StatusBadge tone="neutral" label={phone("draft")} />}
              text={draft.summary || t("untitled")} href={`/workspaces/${tenantId}/social/compose?draft=${draft.id}`} openLabel={t("open")}
              glyphs={platforms.length === 0 ? <span className="text-xs">{t("noAccounts")}</span> : platforms.map((platform, index) => (
                <span key={`${platform}-${index}`} className="inline-flex"><PlatformLogo colored platform={platform} className="size-4" /><span className="sr-only">{platformLabels[platform]}</span></span>
              ))} />
          </li>
        );
      })}
    </ul>
  );
}
