/** Where a draft came from (U07): the shared Item row above an editor. It only tells; the draft is never changed for the person. */
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Link2 } from "lucide-react";
import { SourceChanged } from "@/components/linked-drafts/source-changed";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { useRequest } from "@/hooks/use-request";
import type { DraftOrigin as Origin, DraftTarget } from "@/lib/linked-drafts";

export function DraftOrigin({ tenantId, target, targetId, className }: { tenantId: string; target: DraftTarget; targetId: string; className?: string }) {
  const t = useTranslations("LinkedDrafts"), request = useRequest();
  const [origins, setOrigins] = useState<Origin[]>([]), [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    void request<{ origins: Origin[] }>(`/api/workspaces/${tenantId}/linked-drafts?target=${target}&targetId=${targetId}`, { method: "GET" })
      .then((result) => { if (live && result.ok) setOrigins(result.data.origins); });
    return () => { live = false; };
  }, [request, tenantId, target, targetId, round]);
  if (!origins.length) return null;
  return <ul className={className ?? "grid gap-2"} data-draft-origin="">{origins.map((origin) => <li key={origin.id}>
    <Item size="sm" variant="outline" className="min-h-11 flex-nowrap bg-card max-lg:border-0 max-lg:bg-transparent max-lg:px-1 max-lg:py-0">
      <Link href={origin.href} prefetch={false} className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
        <ItemMedia className="!translate-y-0 !self-center"><Link2 className="size-4 text-muted-foreground" aria-hidden="true" /></ItemMedia>
        <ItemContent className="min-w-0 gap-0"><ItemTitle className="w-full max-lg:hidden"><span className="truncate">{origin.title}</span></ItemTitle>
          <ItemDescription className="text-xs max-lg:hidden">{t("from", { source: t(`sources.${origin.source}`) })}</ItemDescription>
          {/* A phone has one quiet line. */}
          <span className="truncate text-xs text-muted-foreground lg:hidden">{t("fromTitle", { title: origin.title })}</span></ItemContent>
      </Link>
      {/* The editor below holds the draft's words: it is loaded again when they change. */}
      {origin.changed && <ItemActions className="shrink-0">
        <SourceChanged tenantId={tenantId} linkId={origin.id} onClose={({ wrote }) => { if (wrote) window.location.reload(); else setRound((value) => value + 1); }} />
      </ItemActions>}
    </Item></li>)}</ul>;
}
