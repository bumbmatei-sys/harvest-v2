/** Saved community posts (U04-02): Harvest composition of the shared tool rows, the responsive panel and Button; no new kit code. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/responsive-panel";
import { SheetPanel, ToolGroup, ToolRow, ToolRows, sheetPrimary, sheetSecondary } from "@/components/personal/tool-screen";
import { request } from "@/hooks/use-request";
import { phoneAppPresentation } from "@/lib/phone-apps";
import type { SavedPost } from "@/server/saved-posts";
import { useServerRows } from "@/hooks/use-server-rows";

export type SavedPostPage = { items: SavedPost[]; next: number | null };

/** The saved posts one screen holds: more pages on request, and removing one. */
export function useSavedPosts(initial: SavedPostPage) {
  const [page, setPage] = useServerRows(initial), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  async function loadMore() {
    if (page.next === null) return;
    setBusy(true); setError(false);
    const result = await request<SavedPostPage>(`/api/account/saved-posts?offset=${page.next}`, { method: "GET" });
    if (result.ok) setPage((now) => now === page
      ? { items: [...now.items, ...result.data.items.filter((item) => !now.items.some((have) => have.postId === item.postId))], next: result.data.next }
      : now);
    else setError(true);
    setBusy(false);
  }
  async function remove(postId: string) {
    setBusy(true); setError(false);
    const result = await request("/api/account/saved-posts", { method: "PUT", body: { postId, saved: false } });
    // The next page starts one earlier once a row is gone.
    if (result.ok) setPage((now) => now.items.some((item) => item.postId === postId)
      ? { items: now.items.filter((item) => item.postId !== postId), next: now.next === null ? null : Math.max(0, now.next - 1) }
      : now);
    else setError(true);
    setBusy(false);
    return result.ok;
  }
  return { ...page, busy, error, loadMore, remove };
}

/** The "Posts" group of Saved. A post the person can no longer read says so and never shows its words. */
export function SavedPostList({ posts, wanted = "", title }: { posts: ReturnType<typeof useSavedPosts>; wanted?: string; /** The group's heading, with its count when the group stands alone. */ title: string }) {
  const t = useTranslations("AccountScreens.saved"), format = useFormatter();
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = posts.items.filter((post) => !wanted || (post.available && `${post.title} ${post.communityName}`.toLocaleLowerCase().includes(wanted)));
  const current = posts.items.find((post) => post.postId === openId) ?? null;
  const when = (at: string) => format.dateTime(new Date(at), { day: "numeric", month: "short" });
  if (shown.length === 0 && posts.next === null) return null;
  const list = <>
      <ToolRows label={t("chips.post")}>{shown.map((post) => <ToolRow key={post.postId} app={phoneAppPresentation("communities")} title={post.available ? post.title : t("unavailable")}
        subtitle={post.available ? post.communityName : t("savedOn", { date: when(post.savedAt) })} onOpen={() => setOpenId(post.postId)} data={{ "data-saved-row": "post", "data-available": post.available }} />)}</ToolRows>
      {posts.next !== null && <Button type="button" variant="outline" disabled={posts.busy} className="mt-3 min-h-11 w-full rounded-full" onClick={() => void posts.loadMore()}>{t("showMore")}</Button>}

  </>;
  return <div data-saved-posts="">
    <h2 className="text-muted-foreground mb-1 px-1 text-sm font-medium max-lg:hidden">{title}</h2>
    <ToolGroup title={title}>{list}</ToolGroup>
    <ResponsivePanel open={!!current} onOpenChange={(open) => { if (!open) setOpenId(null); }} title={t("kind.post")} name="data-saved-post">
      {current && <div className="flex flex-col gap-3 lg:-mb-2">
        <SheetPanel>
          <h2 className="text-[17px] font-semibold break-words">{current.available ? current.title : t("unavailable")}</h2>
          {current.available && <><p className="text-muted-foreground text-[13px]">{current.communityName}</p>
            {current.excerpt && <p className="text-muted-foreground text-[13px] leading-relaxed break-words">{current.excerpt}</p>}</>}
        </SheetPanel>
        {posts.error && <Alert variant="destructive" role="alert"><AlertDescription>{t("saveFailed")}</AlertDescription></Alert>}
        {current.available && <Button asChild className={sheetPrimary}><Link href={current.href} prefetch={false}>{t("openItem")}</Link></Button>}
        <Button type="button" variant="secondary" className={`${sheetSecondary} bg-foreground/10 hover:bg-foreground/15`} disabled={posts.busy}
          onClick={() => void posts.remove(current.postId).then((done) => { if (done) setOpenId(null); })}>{t("remove")}</Button>
      </div>}
    </ResponsivePanel>
  </div>;
}
