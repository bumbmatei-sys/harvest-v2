"use client";
/** The post page on phones (founder mockup): the post card with its like and comment row, then the comment cards and the bottom "Write a comment" bar with a round send button.
 *  Liking and commenting call the existing forum routes. Styles: community-phone.css. */
import { useFailure } from "@/hooks/use-failure";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ic } from "./ui";
import { forumLimits } from "@/lib/forum";
import { cn } from "@/lib/utils";

export function PostFooter({ slug, postId, title, likes, liked, likesOff, likeDisabled, comments, canReply }: { slug: string; postId: string; title: string; likes: number; liked: boolean; likesOff: boolean; likeDisabled: boolean; comments: number; canReply: boolean }) {
  const t = useTranslations("CommunityPhone.post");
  const [state, setState] = React.useState({ likes, liked }), [busy, setBusy] = React.useState(false), failure = useFailure();
  async function toggle() {
    setBusy(true);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/likes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ targetType: "post", targetId: postId }) }).catch(() => null);
    setBusy(false);
    if (response?.ok) { const result = await response.json() as { liked: boolean }; setState((s) => ({ liked: result.liked, likes: s.likes + (result.liked ? 1 : -1) })); }
    else failure("like", () => void toggle());
  }
  return <div className="cp-postfoot">
    {!likesOff && <button type="button" className={cn("cp-btn cp-tap", state.liked && "cp-liked")} aria-pressed={state.liked} disabled={busy || likeDisabled} onClick={() => void toggle()} aria-label={t(state.liked ? "unlike" : "like", { title })}><Ic name="heart" />{state.likes}</button>}
    <button type="button" className="cp-btn cp-tap" disabled={!canReply} onClick={() => document.getElementById("cp-comment")?.focus()}><Ic name="chat" />{t("comments", { count: comments })}</button>
  </div>;
}

export function CommentBar({ slug, postId, label, placeholder, send }: { slug: string; postId: string; label: string; placeholder: string; send: string }) {
  const router = useRouter(), [body, setBody] = React.useState(""), [busy, setBusy] = React.useState(false), [failed, setFailed] = React.useState(false), failure = useFailure();
  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true); setFailed(false);
    const response = await fetch(`/api/communities/${encodeURIComponent(slug)}/posts/${postId}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: text }) }).catch(() => null);
    setBusy(false);
    if (response?.ok) { setBody(""); router.refresh(); } else { setFailed(true); failure("reply", () => void submit()); }
  }
  return <form className="cp-commentbar" onSubmit={(event) => void submit(event)} data-comment-bar="">
    <label htmlFor="cp-comment" className="sr-only">{label}</label>
    <input id="cp-comment" className="cp-field" maxLength={forumLimits.comment} placeholder={placeholder} value={body} aria-invalid={failed || undefined} onChange={(event) => setBody(event.target.value)} />
    <button type="submit" className="cp-btn cp-round" aria-label={send} disabled={busy || !body.trim()}><Ic name="send" /></button>
  </form>;
}
