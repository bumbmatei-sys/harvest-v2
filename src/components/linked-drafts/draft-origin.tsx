/** Where a draft came from (U07): the shared Item row above an editor. It only tells; the draft is never changed for the person. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Link2 } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { useRequest } from "@/hooks/use-request";
import type { DraftOrigin as Origin, DraftTarget } from "@/lib/linked-drafts";

export function DraftOrigin({ tenantId, target, targetId, className }: { tenantId: string; target: DraftTarget; targetId: string; className?: string }) {
  const t = useTranslations("LinkedDrafts"), request = useRequest();
  const [origins, setOrigins] = useState<Origin[]>([]);
  useEffect(() => {
    let live = true;
    void request<{ origins: Origin[] }>(`/api/workspaces/${tenantId}/linked-drafts?target=${target}&targetId=${targetId}`, { method: "GET" })
      .then((result) => { if (live && result.ok) setOrigins(result.data.origins); });
    return () => { live = false; };
  }, [request, tenantId, target, targetId]);
  if (!origins.length) return null;
  return <ul className={className ?? "grid gap-2"} data-draft-origin="">{origins.map((origin) => <li key={origin.id}>
    <Item size="sm" variant="outline" asChild className="min-h-11 flex-nowrap bg-card">
      <Link href={origin.href} prefetch={false}>
        <ItemMedia className="!translate-y-0 !self-center"><Link2 className="size-4 text-muted-foreground" aria-hidden="true" /></ItemMedia>
        <ItemContent className="min-w-0 gap-0"><ItemTitle className="w-full"><span className="truncate">{origin.title}</span></ItemTitle>
          <ItemDescription className="text-xs">{origin.changed ? t("compare") : t("from", { source: t(`sources.${origin.source}`) })}</ItemDescription></ItemContent>
        {origin.changed && <ItemActions className="shrink-0"><StatusBadge tone="warning" label={t("changed")} /></ItemActions>}
      </Link>
    </Item></li>)}</ul>;
}
