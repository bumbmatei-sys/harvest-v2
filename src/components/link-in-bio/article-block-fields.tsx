/** The Articles block's controls: the shared "latest or choose" fields with the ministry's articles. */
"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArticleRowBody } from "@/components/link-in-bio/blocks/article-row";
import { PickBlockFields, type PickItem } from "@/components/link-in-bio/pick-block-fields";
import { useRequest } from "@/hooks/use-request";
import { shownIn, type BioArticle, type BioBlock } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";

type Block = Extract<BioBlock, { type: "articles" }>;

export function ArticleBlockFields({ block, tenantId, articles, blog, canWrite, onChange, onFound, beforeLeaving }: {
  block: Block; tenantId: string; /** The newest published ones first, then any older one already chosen or found. */ articles: BioArticle[]; blog: string; canWrite: boolean;
  onChange: (patch: Partial<Block>) => void; onFound: (post: BioArticle) => void;
  /** Saves or asks before the editor is left; false when the person stays. */ beforeLeaving: (href: string) => Promise<boolean>;
}) {
  const t = useTranslations("LinkInBio.blocks");
  const request = useRequest(), router = useRouter();
  const item = useCallback((post: BioArticle): PickItem => ({ slug: post.slug, title: post.title, row: <ArticleRowBody blog={blog} post={post} /> }), [blog]);
  // Search looks through every published article, not only the newest ones already here.
  const search = useCallback(async (needle: string) => {
    const result = await request<BioArticle[]>(`/api/workspaces/${tenantId}/link-in-bio/articles?q=${encodeURIComponent(needle)}`, { method: "GET" });
    if (!result.ok) return { error: result.error };
    result.data.forEach(onFound);
    return result.data.filter((post) => shownIn(block.show, post)).map(item);
  }, [request, tenantId, onFound, item, block.show]);
  async function write() {
    // Before the draft is made: staying must not leave an empty one behind.
    if (!await beforeLeaving(`/workspaces/${tenantId}/blog`)) return undefined;
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/blog/posts`, { method: "POST", body: {} });
    if (!result.ok) return result.error;
    router.push(`/workspaces/${tenantId}/blog/${result.data.id}`);
    return null;
  }
    // Offered once there is a mission report to show, or when a block already asks for one kind.
  const show = (block.show || articles.some((post) => post.report)) && <div className="grid gap-2"><p className="text-sm font-medium" id={`ar-show-${block.id}`}>{t("articleShow")}</p>
    <div role="group" aria-labelledby={`ar-show-${block.id}`} className="grid grid-cols-3 gap-2">
      {([undefined, "articles", "reports"] as const).map((kind) => <button key={kind ?? "all"} type="button" aria-pressed={block.show === kind} data-article-show={kind ?? "all"}
        onClick={() => onChange({ show: kind, slugs: block.slugs.filter((slug) => { const post = articles.find((one) => one.slug === slug); return !post || shownIn(kind, post); }) })}
        className={cn("min-h-11 rounded-full border-2 border-transparent bg-muted px-2 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", block.show === kind && "border-foreground bg-card")}>{t(`articleShows.${kind ?? "all"}`)}</button>)}
    </div></div>;
  return <PickBlockFields block={block} extra={show || null} items={articles.filter((post) => shownIn(block.show, post)).map(item)} search={search} onChange={onChange} create={canWrite ? { label: t("articleNew"), run: write } : undefined}
    words={{ which: t("articleWhich"), latest: t("articleLatest"), pick: t("articlePick"), search: t("articleSearch"), gone: t("articleGone"), add: (count) => t("articleAdd", { count }) }} />;
}
