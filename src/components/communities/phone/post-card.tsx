"use client";
/** A forum post card from the founder's mockup (pinned label, author row, title and body, like and comments footer). Used by the Overview and the Forum on phones. */
import { useFailure, worked } from "@/hooks/use-failure";
import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Ava, Ic } from "./ui";
import { cn } from "@/lib/utils";

export type PhonePost = { id: string; title: string; excerpt: string; authorId: string | null; authorName: string; pinned: boolean; likes: number; liked: boolean; likesOff: boolean; comments: number; when: string; category: string };

export function PostCard({ slug, post, menu }: { slug: string; post: PhonePost; /** The post actions menu (copy link, edit, pin, report) on the right of the header. */ menu?: React.ReactNode }) {
  const t = useTranslations("CommunityPhone.post");
  const [state, setState] = React.useState({ likes: post.likes, liked: post.liked }), [busy, setBusy] = React.useState(false), failure = useFailure();
  const href = `/communities/${encodeURIComponent(slug)}/posts/${post.id}`;
  async function toggle() {
    setBusy(true);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/likes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetType: "post", targetId: post.id }) }).catch(() => null);
    setBusy(false);
    if (response?.ok) { worked("like", post.id); const result = await response.json() as { liked: boolean }; setState((s) => ({ liked: result.liked, likes: s.likes + (result.liked ? 1 : -1) })); }
    else failure("like", () => void toggle(), post.id);
  }
  return <article className="cp-card cp-post" data-phone-post="">
    {post.pinned && <div className="cp-pinned"><Ic name="pin" />{t("pinned")}</div>}
    <div className="cp-row">
      <Ava id={post.authorId ?? post.authorName} name={post.authorName} />
      <div className="cp-grow"><h3 className="cp-h3">{post.authorName}</h3><small className="cp-small">{t("meta", { when: post.when, category: post.category })}</small></div>
      {menu}
    </div>
    <Link href={href} prefetch={false} className="cp-postbody" aria-label={t("open", { title: post.title })}>
      <h2 className="cp-h2">{post.title}</h2><p className="cp-p">{post.excerpt}</p>
    </Link>
    <div className="cp-postfoot">
      {!post.likesOff && <button type="button" className={cn("cp-btn cp-tap", state.liked && "cp-liked")} aria-pressed={state.liked} disabled={busy} onClick={() => void toggle()} aria-label={t(state.liked ? "unlike" : "like", { title: post.title })}><Ic name="heart" />{state.likes}</button>}
      <Link href={href} prefetch={false} className="cp-btn cp-tap"><Ic name="chat" />{t("comments", { count: post.comments })}</Link>
      <Link href={href} prefetch={false} className="cp-btn cp-tap" style={{ marginLeft: "auto" }} aria-label={t("open", { title: post.title })}><Ic name="right" /></Link>
    </div>
  </article>;
}
