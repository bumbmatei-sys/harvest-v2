import type { PlannerArticle } from "@/server/blog";
import type { ExternalPlannerDelivery } from "@/server/external-blog";
import type { ApprovalView, PlannerItem } from "@/lib/social/api";
import { socialPlatforms, type SocialPlatform } from "@/lib/social/platforms";

/** One card in the planner: a post on one or more networks, an article with the websites it goes to at the same time, or a copy at its own time. */
export type PlannerEntry = {
  id: string; at: string; text: string;
  status: PlannerItem["status"] | "scheduled" | "published";
  platforms: (SocialPlatform | ExternalPlannerDelivery["platform"])[];
  mediaFileId: string | null;
  /** Waiting for the person looking: what Approve and Decline act on. */
  approval: ApprovalView | null;
} & ({ kind: "post"; items: PlannerItem[] } | { kind: "article"; articleId: string; together: ExternalPlannerDelivery[] } | { kind: "copy"; postId: string; copy: ExternalPlannerDelivery });

/** Deliveries of one draft at one time read as one card, so two networks are not two posts. A failed one keeps its own card. */
export function plannerEntries(items: readonly PlannerItem[], articles: readonly PlannerArticle[], copies: readonly ExternalPlannerDelivery[], approvals: readonly ApprovalView[]): PlannerEntry[] {
  const posts = new Map<string, Extract<PlannerEntry, { kind: "post" }>>();
  for (const item of items) {
    const key = item.draftId ? `${item.draftId}|${item.at}|${item.status}` : item.id;
    const approval = approvals.find((entry) => entry.postId === item.id || (entry.draftId !== null && entry.draftId === item.draftId)) ?? null;
    const known = posts.get(key);
    if (known) {
      known.items.push(item);
      if (item.platform && !known.platforms.includes(item.platform)) known.platforms.push(item.platform);
      known.approval ??= approval;
    } else posts.set(key, { kind: "post", id: item.id, at: item.at, text: item.summary, status: item.status, platforms: item.platform ? [item.platform] : [], mediaFileId: item.mediaFileId, approval, items: [item] });
  }
  const withArticle = new Set<string>();
  const written: PlannerEntry[] = articles.map((article) => {
    const together = copies.filter((copy) => copy.postId === article.id && sameMoment(copy.at, article.at) && copy.status !== "failed");
    for (const copy of together) withArticle.add(copy.id);
    return { kind: "article", id: `article:${article.id}`, articleId: article.id, together, at: toIso(article.at), text: article.title, status: article.status === "published" ? "published" : "scheduled",
      platforms: [...new Set(together.map((copy) => copy.platform))], mediaFileId: null, approval: null };
  });
  const apart: PlannerEntry[] = copies.filter((copy) => !withArticle.has(copy.id)).map((copy) => ({ kind: "copy", id: `blogcopy:${copy.id}`, postId: copy.postId, copy, at: toIso(copy.at), text: copy.title,
    status: copy.status === "failed" ? "failed" : copy.status === "published" ? "published" : "scheduled", platforms: [copy.platform], mediaFileId: null, approval: null }));
  // The networks always stand in the same order (Facebook, then Instagram, as drawn), whatever order the deliveries came in.
  for (const entry of posts.values()) entry.platforms.sort((a, b) => rank(a) - rank(b));
  return [...posts.values(), ...written, ...apart].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
}
const order: readonly string[] = ["facebook", "instagram", ...socialPlatforms.filter((platform) => platform !== "facebook" && platform !== "instagram")];
const rank = (platform: string) => order.indexOf(platform);
const toIso = (value: string | Date) => new Date(value).toISOString();
const sameMoment = (a: string | Date, b: string | Date) => Math.abs(new Date(a).getTime() - new Date(b).getTime()) < 60_000;
