import { communityPostLink } from "@/lib/site-address";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft, FileText } from "lucide-react";
import { getDb } from "@/db/client";
import { getPost, memberDirectory } from "@/server/community-forum";
import { pageSession } from "@/server/page-session";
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
import { Ic } from "@/components/communities/phone/ui";
import { EditHistory } from "@/components/communities/edit-history";

// A missing or removed post is not found; a non-member never gets here (the member layout redirects).
const missingPost = (error: unknown): never => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; };

export default async function PostPage({ params }: { params: Promise<{ slug: string; postId: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug, postId } = await params, me = session.user.id;
  const { context, post, attachments, comments } = await getPost(getDb(), me, slug, postId).catch(missingPost);
  const t = await getTranslations("CommunityForum"), format = await getFormatter(), files = `/api/communities/${context.slug}/files`;
  const isAuthor = post.authorId === me, muted = context.mutedUntil, myName = session.user.name?.trim() || t("unnamed");
  const category = context.categories.find((c) => c.id === post.categoryId);
  const canReply = !post.held && !post.commentsOff && !muted;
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
    : muted ? <Alert><AlertDescription>{t("mutedUntil", { date: format.dateTime(muted, { dateStyle: "medium", timeStyle: "short" }) })}</AlertDescription></Alert>
    : <ReplyForm slug={context.slug} postId={post.id} me={myName} />;
  const tp = await getTranslations("CommunityPhone.forum");
  return <div className="cp"><div data-surface="sunken" data-cp-thread="" className="min-w-0 p-4 max-lg:p-0 lg:p-6"><div className="mx-auto w-full min-w-0 space-y-3 lg:max-w-2xl">
    {/* Phones (founder mockup): the room header "Discussion" with a back button, then the post and its comments as cards. */}
    <div className="cp-roomhead lg:hidden"><Link href={`/communities/${context.slug}/forum`} prefetch={false} className="cp-btn cp-icon" aria-label={t("backToForum")}><Ic name="back" /></Link><h2 className="cp-h2">{tp("discussion")}</h2></div>
    <Link href={`/communities/${context.slug}/forum`} prefetch={false} className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground/80 hover:text-foreground max-lg:hidden">
      <ArrowLeft className="size-4" aria-hidden="true" />{t("backToForum")}</Link>
    <PostThread slug={context.slug} category={category} footer={footer}
      post={{ ...post, excerpt: "", comments: comments.length, hasVideo: Boolean(post.video) }}
      detail={{ body, likeDisabled: post.held || Boolean(muted), replyTarget: canReply ? "reply-body" : undefined }}
      meta={post.editedAt && <>
        <span className="text-muted-foreground text-xs">{t("edited")}</span>
        {context.canModerate && <EditHistory slug={context.slug} targetType="post" targetId={post.id} name={post.title} compact />}
      </>}
      menu={<PostMenu slug={context.slug} copyHref={communityPostLink(context.slug, post.id)} post={{ id: post.id, title: post.title, pinned: post.pinned, held: post.held, harvestHidden: post.harvestHidden }} isAuthor={isAuthor} canModerate={context.canModerate} detail
        edit={canEdit ? { categories: context.categories, author: myName, people, initial: { id: post.id, categoryId: post.categoryId, title: post.title, body: post.body, videoUrl: post.videoUrl,
          cover: post.coverFileId ? { id: post.coverFileId, name: t("currentCover") } : null, attachments: attachments.map((a) => ({ id: a.id, name: a.name })),
          commentsOff: post.commentsOff, likesOff: post.likesOff, details: { photos: details.photos.map((p) => ({ id: p.id, name: p.name })), location: details.location, feeling: details.feeling,
            mentions: details.mentions.map((m) => ({ id: m.userId, name: m.name })),
            // A reference that is no longer available is dropped on save; the server would refuse it.
            linkedItems: details.linkedItems.flatMap((item) => item.available ? [{ ...item, available: true as const }] : []) } } } : undefined} />}>
      <PostComments count={comments.length}>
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
  </div></div></div>;
}
