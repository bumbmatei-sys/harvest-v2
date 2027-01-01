import { communityPostLink } from "@/lib/site-address";
import { Button } from "@/components/ui/button";
import { commentPage, pages } from "@/lib/community-lists";
import Link from "next/link";
import type { DateTimeFormatOptions } from "next-intl";
import { takesPlace } from "@/lib/reader-zone";
import { readerZone } from "@/server/reader-zone";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, FileText } from "lucide-react";
import { getDb } from "@/db/client";
import { getPost, memberDirectory } from "@/server/community-forum";
import { savedPostIds } from "@/server/saved-posts";
import { pageSession } from "@/server/page-session";
import { serverNow } from "@/server/event-page";
import { communitiesEnabled } from "@/server/communities-mode";
import { AccessError } from "@/server/permissions";
import { notFound } from "next/navigation";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { VideoEmbedView } from "@/components/forum/video-embed";
import { LikeButton } from "@/components/forum/like-button";
import { CommentActions, PostMenu, ReplyForm } from "@/components/forum/forum-actions";
import { forumAuthorName, HiddenByHarvest } from "@/components/forum/post-card";
import { PostComment, PostComments, PostThread } from "@/components/forum/post-thread";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ReportDialog } from "@/components/communities/report-dialog";
import { Ava, Ic } from "@/components/communities/phone/ui";
import { CommentBar, PostFooter } from "@/components/communities/phone/post-view";
import { LinkedItemCards, PostDetailsByline, PostLocation, PostPhotos } from "@/components/forum/post-details";
import { Section } from "@/components/communities/phone/ui";
import { EditHistory } from "@/components/communities/edit-history";

// A missing or removed post is not found; a non-member never gets here (the member layout redirects).
const missingPost = (error: unknown): never => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; };

export default async function PostPage({ params, searchParams }: { params: Promise<{ slug: string; postId: string }>; searchParams?: Promise<{ comments?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug, postId } = await params, me = session.user.id;
  const shown = pages((await searchParams)?.comments, commentPage);
  const { context, post, attachments, comments, earlier, total } = await getPost(getDb(), me, slug, postId, shown * commentPage).catch(missingPost);
  const t = await getTranslations("CommunityForum"), format = await getFormatter(), files = `/api/communities/${context.slug}/files`;
  // Muted until a moment: on the reader's clock, the zone named until their browser has told us it.
  const zone = await readerZone();
  const isAuthor = post.authorId === me, muted = context.mutedUntil, myName = session.user.name?.trim() || t("unnamed");
  const category = context.categories.find((c) => c.id === post.categoryId);
  const canReply = !post.held && !post.commentsOff && !muted && !context.archived;
  const saved = (await savedPostIds(getDb(), me)).includes(post.id);
  const canEdit = isAuthor && !muted, details = post.postDetails;
  const people = canEdit ? (await memberDirectory(getDb(), me, slug)).members.filter((m) => m.userId !== me).map((m) => ({ id: m.userId, name: m.name })) : [];
  const body = <>
    {post.video && <VideoEmbedView video={post.video} title={post.title} />}
    <RichTextView doc={post.body} />
    {attachments.length > 0 && <section aria-labelledby="post-attachments" className="space-y-2">
      <h3 id="post-attachments" className="text-sm font-medium">{t("attachments")}</h3>
      <ul className="space-y-2">{attachments.map((a) => <li key={a.id}><a href={`${files}/${a.id}`} className="flex min-h-11 items-center gap-3 rounded-md border px-3 text-sm hover:bg-muted">
        <FileText className="size-4" aria-hidden="true" /><span className="min-w-0 flex-1 truncate">{a.name}</span></a></li>)}</ul></section>}
  </>;
  const footer = post.held ? null : post.commentsOff ? <p className="text-sm text-muted-foreground">{t("commentsClosed")}</p>
    : muted ? <Alert><AlertDescription>{t("mutedUntil", { date: format.dateTime(muted, takesPlace(muted, zone ?? "UTC", zone) as DateTimeFormatOptions) })}</AlertDescription></Alert>
    : <ReplyForm slug={context.slug} postId={post.id} me={myName} />;
  const tp = await getTranslations("CommunityPhone.forum"), tpp = await getTranslations("CommunityPhone.post"), now = serverNow();
  const postMenu = <PostMenu slug={context.slug} copyHref={communityPostLink(context.slug, post.id)} post={{ id: post.id, title: post.title, pinned: post.pinned, held: post.held, harvestHidden: post.harvestHidden }} isAuthor={isAuthor} canModerate={context.canModerate} saved={saved}
    edit={canEdit ? { categories: context.categories, author: myName, people, initial: { id: post.id, editedAt: post.editedAt?.toISOString() ?? null, categoryId: post.categoryId, title: post.title, body: post.body, videoUrl: post.videoUrl,
      cover: post.coverFileId ? { id: post.coverFileId, name: t("currentCover") } : null, attachments: attachments.map((a) => ({ id: a.id, name: a.name })),
      commentsOff: post.commentsOff, likesOff: post.likesOff, details: { photos: details.photos.map((p) => ({ id: p.id, name: p.name })), location: details.location, feeling: details.feeling,
        mentions: details.mentions.map((m) => ({ id: m.userId, name: m.name })),
        linkedItems: details.linkedItems.flatMap((item) => item.available ? [{ ...item, available: true as const }] : []) } } } : undefined} />;
  // A long thread shows its newest comments; the earlier ones are one tap away.
  const earlierLink = earlier && <Button asChild variant="outline" className="min-h-11 w-full" data-earlier-comments=""><Link href={`/communities/${context.slug}/posts/${post.id}?comments=${shown + 1}`} prefetch={false} scroll={false}>{t("earlierComments")}</Link></Button>;
  // Phones (founder mockup): Discussion header, the post card, "Comments · N", comment cards and the bottom comment bar. Video, photos, location, linked items and edit history stay in the post card.
  const phone = <div className="cp cp-main lg:hidden" data-post-phone="">
    <div className="cp-roomhead"><Link href={`/communities/${context.slug}/forum`} prefetch={false} className="cp-btn cp-icon" aria-label={t("backToForum")}><Ic name="back" /></Link><h2 className="cp-h2">{tp("discussion")}</h2></div>
    <article aria-label={post.title} className="cp-card cp-post">
      {post.pinned && <div className="cp-pinned"><Ic name="pin" />{tpp("pinned")}</div>}
      <div className="cp-row">
        <Ava id={post.authorId ?? "former"} name={post.authorId ? forumAuthorName(t, post.authorId, post.authorName) : ""} />
        <div className="cp-grow"><h3 className="cp-h3">{forumAuthorName(t, post.authorId, post.authorName)}</h3><small className="cp-small">{tpp("meta", { when: format.relativeTime(post.createdAt, now), category: category?.name ?? "" })}</small></div>
        {postMenu}
      </div>
      <h2 className="cp-h2">{post.title}</h2>
      <div className="cp-p" style={{ display: "grid", gap: 12 }}>
        {body}
        {/* eslint-disable-next-line @next/next/no-img-element -- authenticated redirect to a short-lived signed URL; not optimisable */}
        {post.coverFileId && <img src={`/api/communities/${context.slug}/files/${post.coverFileId}`} alt="" className="size-full rounded-lg object-cover" />}
        {details.photos.length > 0 && <PostPhotos slug={context.slug} photos={details.photos} />}
        {details.location && <PostLocation location={details.location} />}
        <PostDetailsByline slug={context.slug} details={details} />
        <LinkedItemCards items={details.linkedItems} />
        {post.editedAt && <p className="cp-small" style={{ display: "flex", gap: 8, alignItems: "center" }}>{t("edited")}{context.canModerate && <EditHistory slug={context.slug} targetType="post" targetId={post.id} name={post.title} compact />}</p>}
      </div>
      <PostFooter slug={context.slug} postId={post.id} title={post.title} likes={post.likes} liked={post.liked} likesOff={post.likesOff} likeDisabled={post.held || Boolean(muted) || context.archived} comments={total} canReply={canReply} />
    </article>
    <Section title={tpp("commentsTitle", { count: total })} />
    {earlierLink}
    {comments.map((c) => { const name = forumAuthorName(t, c.authorId, c.authorName); return <div key={c.id} className="cp-card cp-pad cp-comment">
      <div className="cp-row"><Ava id={c.authorId ?? "former"} name={c.authorId ? name : ""} /><div className="cp-grow"><h3 className="cp-h3">{name}</h3><small className="cp-small">{format.relativeTime(c.createdAt, now)}</small></div></div>
      <p className="cp-p">{c.body}</p>
      <div className="cp-commentacts">
        <LikeButton className="text-muted-foreground h-auto min-h-11 px-2 text-sm" slug={context.slug} targetType="comment" targetId={c.id} likes={c.likes} liked={c.liked} disabled={post.likesOff || c.held || Boolean(muted)} label={name} />
        {(c.held || c.harvestHidden) && <>{c.held && <Badge variant="outline">{t("awaitingReview")}</Badge>}{c.harvestHidden && <HiddenByHarvest />}</>}
        <CommentActions slug={context.slug} commentId={c.id} isAuthor={c.authorId === me} canModerate={context.canModerate} name={name} />
        {context.canModerate && c.edits > 0 && <EditHistory slug={context.slug} targetType="comment" targetId={c.id} name={name} compact />}
        {c.authorId !== me && !c.held && !c.harvestHidden && <ReportDialog slug={context.slug} targetType="comment" targetId={c.id} name={name} compact harvest />}
      </div>
    </div>; })}
    {comments.length === 0 && <div className="cp-card cp-empty"><Ic name="chat" /><h3 className="cp-h3">{tpp("noComments")}</h3>{canReply && <p className="cp-p">{tpp("noCommentsBody")}</p>}</div>}
    {canReply && <CommentBar slug={context.slug} postId={post.id} label={tpp("commentLabel")} placeholder={tpp("writeComment")} send={tpp("send")} />}
  </div>;
  return <>{phone}<div className="max-lg:hidden"><div data-surface="sunken" className="min-w-0 p-4 lg:p-6"><div className="mx-auto w-full min-w-0 space-y-3 lg:max-w-2xl">
    <Link href={`/communities/${context.slug}/forum`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground/80 hover:text-foreground max-lg:hidden">
      <ArrowLeft className="size-4" aria-hidden="true" />{t("backToForum")}</Link>
    <PostThread slug={context.slug} category={category} footer={footer}
      post={{ ...post, excerpt: "", comments: total, hasVideo: Boolean(post.video) }}
      detail={{ body, likeDisabled: post.held || Boolean(muted) || context.archived, replyTarget: canReply ? "reply-body" : undefined }}
      meta={post.editedAt && <>
        <span className="text-muted-foreground text-xs">{t("edited")}</span>
        {context.canModerate && <EditHistory slug={context.slug} targetType="post" targetId={post.id} name={post.title} compact />}
      </>}
      menu={<PostMenu slug={context.slug} copyHref={communityPostLink(context.slug, post.id)} post={{ id: post.id, title: post.title, pinned: post.pinned, held: post.held, harvestHidden: post.harvestHidden }} isAuthor={isAuthor} canModerate={context.canModerate} detail saved={saved}
        edit={canEdit ? { categories: context.categories, author: myName, people, initial: { id: post.id, editedAt: post.editedAt?.toISOString() ?? null, categoryId: post.categoryId, title: post.title, body: post.body, videoUrl: post.videoUrl,
          cover: post.coverFileId ? { id: post.coverFileId, name: t("currentCover") } : null, attachments: attachments.map((a) => ({ id: a.id, name: a.name })),
          commentsOff: post.commentsOff, likesOff: post.likesOff, details: { photos: details.photos.map((p) => ({ id: p.id, name: p.name })), location: details.location, feeling: details.feeling,
            mentions: details.mentions.map((m) => ({ id: m.userId, name: m.name })),
            // A reference that is no longer available is dropped on save; the server would refuse it.
            linkedItems: details.linkedItems.flatMap((item) => item.available ? [{ ...item, available: true as const }] : []) } } } : undefined} />}>
      <PostComments count={total}>
        {earlierLink}
        {comments.map((c) => { const name = forumAuthorName(t, c.authorId, c.authorName); return <PostComment key={c.id} authorId={c.authorId} authorName={c.authorName} body={c.body} createdAt={c.createdAt}
          like={<LikeButton className="text-muted-foreground h-auto min-h-11 px-2 text-sm lg:min-h-8" slug={context.slug} targetType="comment" targetId={c.id} likes={c.likes} liked={c.liked} disabled={post.likesOff || c.held || Boolean(muted)} label={name} />}
          badges={(c.held || c.harvestHidden) && <>{c.held && <Badge variant="outline">{t("awaitingReview")}</Badge>}{c.harvestHidden && <HiddenByHarvest />}</>}
          actions={<>
            <CommentActions slug={context.slug} commentId={c.id} isAuthor={c.authorId === me} canModerate={context.canModerate} name={name} />
            {context.canModerate && c.edits > 0 && <EditHistory slug={context.slug} targetType="comment" targetId={c.id} name={name} compact />}
            {c.authorId !== me && !c.held && !c.harvestHidden && <ReportDialog slug={context.slug} targetType="comment" targetId={c.id} name={name} compact harvest />}
          </>} />; })}
      </PostComments>
    </PostThread>
  </div></div></div></>;
}
