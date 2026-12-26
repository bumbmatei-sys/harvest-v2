/** Harvest-owned card of one planner entry, as the founder's approved drawing (docs/design/reference/social, 23 Dec 2026). Composed from the installed Button and StatusBadge and the shared network logos; no kit code. */
"use client";
import { Newspaper } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { AppTile } from "@/components/phone-nav/app-dock";
import { useFileUrl } from "@/components/blog/use-file-url";
import { PlatformLogo } from "@/components/social/platform-logo";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { platformLabels } from "@/lib/social/labels";
import type { PlannerEntry } from "@/lib/social/planner-entries";
import { formatClock } from "@/lib/social/time";
import { deliveryTone } from "@/components/social/delivery-results";
import type { SocialPlatform } from "@/lib/social/platforms";

/** The network marks in their own colours, an article's mark first; the names are read out. */
export function EntryMarks({ entry }: { entry: PlannerEntry }) {
  const t = useTranslations("SocialPublish.planner");
  return <span className="flex shrink-0 items-center gap-1">
    {entry.kind !== "post" && <span className="inline-flex"><AppTile app={{ icon: Newspaper, tone: "orange" }} className="size-5 rounded-[6px]" /><span className="sr-only">{t("article")}</span></span>}
    {entry.platforms.map((platform) => <span key={platform} className="inline-flex"><PlatformLogo colored platform={platform as SocialPlatform} className="size-5" /><span className="sr-only">{platformLabels[platform as SocialPlatform] ?? platform}</span></span>)}
  </span>;
}

export function EntryStatus({ entry }: { entry: PlannerEntry }) {
  const t = useTranslations("SocialPublish.planner"), status = useTranslations("SocialPublish.status");
  return entry.approval ? <StatusBadge tone="warning" dot label={t("waiting")} /> : <StatusBadge tone={deliveryTone(entry.status)} dot label={status(entry.status)} />;
}

/** The attached picture, small; a video or a file that cannot be shown leaves no hole. */
export function EntryPicture({ tenantId, fileId, className }: { tenantId: string; fileId: string | null; className: string }) {
  const file = useFileUrl(tenantId, fileId);
  // eslint-disable-next-line @next/next/no-img-element -- a short signed file link from the server, not optimisable
  return file.url ? <img src={file.url} alt="" className={className} onError={(event) => { event.currentTarget.style.display = "none"; }} /> : null;
}

export function PlannerCard({ tenantId, entry, zone, busy, onOpen, onApprove, onDecline, when, full }: {
  tenantId: string; entry: PlannerEntry; zone: string; busy: boolean; onOpen: () => void; onApprove: () => void; onDecline: () => void;
  /** Said instead of the clock time, where cards of different days sit together. */ when?: string; /** The whole text. */ full?: boolean;
}) {
  const t = useTranslations("SocialPublish.planner"), locale = useLocale();
  return <article className="rounded-[20px] border border-border/60 bg-card p-4 shadow-soft" data-testid="planner-card" data-kind={entry.kind}>
    <button type="button" onClick={onOpen} className="flex w-full min-w-0 items-start gap-3 rounded-lg text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2"><EntryMarks entry={entry} /><span className="text-sm font-medium">{when ?? formatClock(entry.at, zone, locale)}</span><span className="ms-auto"><EntryStatus entry={entry} /></span></span>
        <span className={full ? "block whitespace-pre-wrap break-words text-[15px]" : "line-clamp-3 block break-words text-[15px]"}>{entry.text || t("noText")}</span>
      </span>
      <EntryPicture tenantId={tenantId} fileId={entry.mediaFileId} className="size-14 shrink-0 rounded-[12px] object-cover" />
    </button>
    {entry.approval && <div className="mt-3 grid grid-cols-2 gap-2">
      <Button type="button" variant="secondary" className="min-h-11 rounded-full text-base" aria-disabled={busy || undefined} onClick={() => { if (!busy) onDecline(); }}>{t("decline")}</Button>
      <Button type="button" className="min-h-11 rounded-full text-base" aria-disabled={busy || undefined} onClick={() => { if (!busy) onApprove(); }}>{t("approve")}</Button>
    </div>}
  </article>;
}
