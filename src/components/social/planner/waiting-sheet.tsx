/** Harvest-owned: every post waiting for a yes or no, whatever its date, as the planner's own cards in the installed sheet. No kit code. Notes: docs/ui-sources/send-for-approval.md. */
"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { PlannerCard } from "@/components/social/planner/planner-card";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { socialApi, type ConnectionView, type WaitingPost } from "@/lib/social/api";
import type { PlannerEntry } from "@/lib/social/planner-entries";
import { formatWhen } from "@/lib/social/time";

type State = { posts: WaitingPost[]; next: number | null; firstGone: boolean } | "loading" | "failed";

export function WaitingSheet({ tenantId, open, onOpenChange, first, connections, zone, reloadKey, busy, onApprove, onDecline }: {
  tenantId: string; open: boolean; onOpenChange: (open: boolean) => void; /** The request a notice is about: shown at the top, in full. */ first: string | null;
  connections: readonly ConnectionView[]; zone: string; reloadKey: number; busy: boolean; onApprove: (entry: PlannerEntry) => void; onDecline: (entry: PlannerEntry) => void;
}) {
  const t = useTranslations("SocialPublish.planner"), locale = useLocale(), router = useRouter(), api = useMemo(() => socialApi(tenantId), [tenantId]);
  const [state, setState] = useState<State>("loading"), [full, setFull] = useState<string | null>(null), [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    api.waiting(0, first, controller.signal).then(setState).catch(() => { if (!controller.signal.aborted) setState("failed"); });
    return () => controller.abort();
  }, [api, open, first, reloadKey]);
  const more = useCallback(async () => {
    if (typeof state === "string" || state.next === null) return;
    setLoading(true);
    try {
      const page = await api.waiting(state.next, first);
      setState({ ...state, next: page.next, posts: [...state.posts, ...page.posts.filter((post) => !state.posts.some((known) => known.approval.id === post.approval.id))] });
    } catch { setState("failed"); } finally { setLoading(false); }
  }, [api, first, state]);
  const entryOf = (post: WaitingPost): PlannerEntry => ({ kind: "post", id: post.approval.id, at: post.at ?? new Date(0).toISOString(), text: post.text, status: post.at ? "scheduled" : "draft",
    platforms: connections.filter((connection) => post.connectionIds.includes(connection.id)).map((connection) => connection.platform), mediaFileId: post.mediaFileId, approval: post.approval, items: [] });
  return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent className="w-full overflow-y-auto sm:max-w-md" aria-describedby={undefined} data-testid="waiting-sheet">
    <SheetHeader><SheetTitle>{t("waiting")}</SheetTitle></SheetHeader>
    <div className="space-y-3 p-4 pt-0">
      {state === "loading" ? <div className="space-y-3" role="status" aria-label={t("waiting")}><Skeleton className="h-32 w-full rounded-[20px]" /></div>
        : state === "failed" ? <p className="text-sm text-destructive" role="alert">{t("loadFailed")}</p>
        : <>
          {state.firstGone && <p className="text-sm text-muted-foreground" role="status" data-testid="waiting-gone">{t("notWaiting")}</p>}
          {state.posts.length === 0 && !state.firstGone && <p className="text-sm text-muted-foreground">{t("nothingWaiting")}</p>}
          <ul className="m-0 list-none space-y-3 p-0">
            {state.posts.map((post) => { const entry = entryOf(post), id = post.approval.id, asked = id === first;
              return <li key={id} className={asked ? "rounded-[22px] ring-2 ring-primary ring-offset-2 ring-offset-background" : undefined} data-asked={asked || undefined}>
                <PlannerCard tenantId={tenantId} entry={entry} zone={zone} busy={busy} when={post.at ? formatWhen(post.at, zone, locale) : t("noTime")} full={asked || full === id}
                  onOpen={() => { if (post.editable && post.approval.draftId) router.push(`/workspaces/${tenantId}/social/compose?draft=${post.approval.draftId}`); else setFull((current) => current === id ? null : id); }}
                  onApprove={() => onApprove(entry)} onDecline={() => onDecline(entry)} />
              </li>; })}
          </ul>
          {state.next !== null && <Button type="button" variant="secondary" className="min-h-11 w-full rounded-full" aria-disabled={loading || undefined} onClick={() => { if (!loading) void more(); }}>{t("showMore")}</Button>}
        </>}
    </div>
  </SheetContent></Sheet>;
}
