/** Derived from Shadcn UI Kit item list-block5 (premium), registry retrieved 2026-12-03, approved 2026-12-03 (Harvest Mobile M7). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useState } from "react";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { PlatformLogo } from "@/components/social/platform-logo";
import { platformLabels } from "@/lib/social/labels";
import type { PostRow } from "@/lib/social/analytics-view";
import { ageInDays, bestPosts, exposureOf } from "@/lib/social/phone-publish";

/** One post row: the platform glyph, an optional label (Most viewed), the publish time, and "views · likes · 2.5× usual · age" from the reported readings only. */
function PostItem({ post, label, timezone, onOpen }: { post: PostRow; label?: string; timezone: string; onOpen: (post: PostRow) => void }) {
  const t = useTranslations("SocialPhone.analytics"), cards = useTranslations("SocialAnalytics.cards"), posts = useTranslations("SocialAnalytics.posts"), format = useFormatter();
  const linked = post.plannerPostId !== null;
  const exposure = exposureOf(post), likes = post.metrics.likes.value, engagement = post.metrics.engagement.value;
  const when = format.dateTime(new Date(post.publishedAt), { timeZone: timezone, dateStyle: "medium", timeStyle: "short" });
  const parts = [
    exposure ? `${format.number(exposure.value, { notation: "compact" })} ${cards(exposure.metric).toLowerCase()}` : null,
    likes !== null ? t("likes", { count: likes }) : null,
    engagement !== null && likes === null ? `${format.number(engagement, { notation: "compact" })} ${cards("engagement").toLowerCase()}` : null,
    post.usual ? t("usual", { multiple: format.number(post.usual.multiple, { maximumFractionDigits: 1 }) }) : null,
    t("age", { days: ageInDays(post.publishedAt) }),
    linked ? null : posts("external"),
  ].filter(Boolean).join(" · ");
  const body = <>
    <ItemMedia className="text-muted-foreground mt-0.5 self-start">
      <PlatformLogo colored platform={post.platform} className="size-4" />
      <span className="sr-only">{platformLabels[post.platform]}</span>
    </ItemMedia>
    <ItemContent>
      {label && <ItemDescription className="text-xs">{label}</ItemDescription>}
      <ItemTitle className="text-[15px] font-normal">{when}</ItemTitle>
      <ItemDescription className="text-xs tabular-nums" data-usual={post.usual?.multiple}>{parts}</ItemDescription>
    </ItemContent>
    {linked && <ItemActions><ChevronRight className="text-muted-foreground size-4" aria-hidden="true" /></ItemActions>}
  </>;
  const itemClass = "min-h-11 rounded-none px-0";
  return <div role="listitem" className="border-b last:border-b-0">{linked
    ? <Item asChild size="sm" className={cn(itemClass, "cursor-pointer")} data-testid="post-row" data-linked="true">
        <button type="button" onClick={() => onOpen(post)} aria-label={posts("open", { platform: platformLabels[post.platform], time: when })} className="w-full text-left">{body}</button>
      </Item>
    : <Item size="sm" className={itemClass} data-testid="post-row" data-linked="false">{body}</Item>}</div>;
}

/**
 * "Best this period" (Most viewed, Most liked) and "Top posts" (Eden 03, prototype Analytics), from the report's ranked posts. The Top posts menu keeps
 * the desktop's top and bottom order.
 */
export function PhonePostLists({ top, bottom, timezone, onOpen }: { top: readonly PostRow[]; bottom: readonly PostRow[]; timezone: string; onOpen: (post: PostRow) => void }) {
  const t = useTranslations("SocialPhone.analytics"), posts = useTranslations("SocialAnalytics.posts");
  const [which, setWhich] = useState<"top" | "bottom">("top");
  const best = bestPosts(top);
  const rows = which === "top" ? top : bottom;
  return (
    <>
      {(best.viewed || best.liked) && <section className="flex flex-col gap-3" data-testid="best-posts">
        <h2 className="text-muted-foreground text-sm">{t("best")}</h2>
        <Card className="w-full gap-2 rounded-2xl py-2">
          <CardContent className="px-4">
            <ItemGroup className="gap-0 has-data-[size=sm]:gap-0">
              {best.viewed && <PostItem post={best.viewed} label={t("mostViewed")} timezone={timezone} onOpen={onOpen} />}
              {best.liked && <PostItem post={best.liked} label={t("mostLiked")} timezone={timezone} onOpen={onOpen} />}
            </ItemGroup>
          </CardContent>
        </Card>
      </section>}
      <Card className="w-full gap-2 rounded-2xl" data-testid="posts-card">
        <CardHeader className="px-4">
          <CardTitle className="text-base">{which === "top" ? t("topPosts") : t("bottomPosts")}</CardTitle>
          <CardAction>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-responsive" aria-label={posts("order")} data-testid="posts-order">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup value={which} onValueChange={(value) => setWhich(value as "top" | "bottom")}>
                  <DropdownMenuRadioItem value="top" className="min-h-11">{posts("top")}</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="bottom" className="min-h-11">{posts("bottom")}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>
        </CardHeader>
        <CardContent className="px-4">
          {rows.length === 0 ? <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm" data-testid="posts-empty">{posts("empty")}</p> : (
            <ItemGroup className="gap-0 has-data-[size=sm]:gap-0" data-testid="posts-list">
              {rows.map((post) => <PostItem key={`${post.connectionId}:${post.ref}`} post={post} timezone={timezone} onOpen={onOpen} />)}
            </ItemGroup>
          )}
        </CardContent>
      </Card>
    </>
  );
}
