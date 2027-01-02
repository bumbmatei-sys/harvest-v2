/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/apps/social-media/page.tsx; code written for Harvest, no kit code copied. Centred feed of post cards (max-w-2xl) on a sunken page surface; categories as chips above the feed and the composer card at the top in place of the kit left column; the stories row and right-hand suggestions are not used. */
import { ComputerVersion } from "@/components/phone-nav/computer-version";
import { phoneDevice } from "@/server/reader-zone";
import { forumAuthorName } from "@/components/forum/post-card";
import { ChipRow } from "@/components/discover/discover-chips";
import { communityPostLink } from "@/lib/site-address";
import { notFound } from "next/navigation";
import type { DateTimeFormatOptions } from "next-intl";
import { takesPlace } from "@/lib/reader-zone";
import { readerZone } from "@/server/reader-zone";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { listPosts, memberDirectory } from "@/server/community-forum";
import { myWarnings } from "@/server/community-moderation";
import { WarningAlerts } from "@/components/communities/warning-alerts";
import { WelcomeCard } from "@/components/communities/welcome-card";
import { pageSession } from "@/server/page-session";
import { savedPostIds } from "@/server/saved-posts";
import { serverNow } from "@/server/event-page";
import { communitiesEnabled } from "@/server/communities-mode";
import { orPublicPage } from "@/server/community-member-page";
import { PostComposer } from "@/components/forum/post-composer";
import { parseDiscussionQuery } from "@/lib/linked-drafts";
import { discussionSeed } from "@/server/linked-drafts";
import { PostCard } from "@/components/forum/post-card";
import { CategoryPills } from "@/components/forum/category-pills";
import { ForumPhoneFilters } from "@/components/forum/forum-phone-filters";
import { ForumPager } from "@/components/forum/forum-pager";
import { PostMenu } from "@/components/forum/forum-actions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState } from "@/components/empty-state";
import { PostCard as PhonePostCard } from "@/components/communities/phone/post-card";
import { Empty, Ic } from "@/components/communities/phone/ui";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ category?: string; sort?: string; page?: string; new?: string; from?: string }> };

// C10: the forum. Categories column, New / Best this week, post cards (Eden design, Studio Admin style).
export default async function ForumPage({ params, searchParams }: Props) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, query = await searchParams;
  const page = Math.min(1000, Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1));
  const category = query.category && /^[0-9a-f-]{36}$/.test(query.category) ? query.category : undefined, sort = query.sort === "best" ? "best" : "new";
  const { context, posts, hasMore } = await listPosts(getDb(), session.user.id, slug, { category, sort, page }).catch(orPublicPage(slug));
  const t = await getTranslations("CommunityForum"), format = await getFormatter(), base = `/communities/${context.slug}/forum`;
  // Muted until a moment: on the reader's clock, the zone named until their browser has told us it.
  const zone = await readerZone();
  const warnings = await myWarnings(getDb(), session.user.id, slug);
  const saved = new Set(await savedPostIds(getDb(), session.user.id));
  // C15a: "Introduce yourself" opens the composer on the introductions category.
  const composeIn = context.canCreatePost ? context.categories.find((c) => c.id === query.new && (context.canModerate || !c.hostsOnly))?.id : undefined;
  // U07-03: "Community discussion" on a record opens the composer filled in with its words, for someone who may read that record.
  const from = context.canCreatePost ? parseDiscussionQuery(query.from) : null;
  const seed = from ? await discussionSeed(getDb(), session.user.id, context.tenantId, from) : null;
  const href = (next: { category?: string; sort?: string; page?: number }) => { const q = new URLSearchParams(); const c = "category" in next ? next.category : category, s = next.sort ?? sort;
    if (c) q.set("category", c); if (s === "best") q.set("sort", "best"); if (next.page && next.page > 1) q.set("page", String(next.page)); return q.size ? `${base}?${q}` : base; };
  const categoryName = (id: string) => context.categories.find((c) => c.id === id);
  const me = session.user.name?.trim() || t("unnamed");
  // "Who can create forum posts" (#323): with Only hosts, members get no composer; replies stay open.
  const canPost = context.canCreatePost;
  const people = canPost ? (await memberDirectory(getDb(), session.user.id, slug)).members.filter((m) => m.userId !== session.user.id).map((m) => ({ id: m.userId, name: m.name })) : [];
  const chips = [{ id: undefined, name: t("allPosts"), emoji: null, hostsOnly: false }, ...context.categories];
  const tp = await getTranslations("CommunityPhone.forum"), now = serverNow();
  const menuFor = (post: (typeof posts)[number]) => <PostMenu slug={context.slug} copyHref={communityPostLink(context.slug, post.id)} post={{ id: post.id, title: post.title, pinned: post.pinned, held: post.held, harvestHidden: post.harvestHidden }} isAuthor={post.authorId === session.user.id} canModerate={context.canModerate} saved={saved.has(post.id)} />;
  // A phone is not sent the computer's screen (ComputerVersion).
  const onPhone = await phoneDevice();
  // Phones (founder mockup): title with the Write button, category chips, post cards, Newer and Older. Writing keeps the existing composer window.
  const phone = <div className={cn("cp cp-main", onPhone ? "lg:has-[~*_[data-computer-version]]:hidden" : "lg:hidden")} data-forum-phone="">
    <div className="cp-between"><div><h1 className="cp-h1">{tp("title")}</h1><p className="cp-sub">{tp("subtitle")}</p></div>
      {canPost && <PostComposer key={composeIn ?? "write"} phoneWrite openOn="phone" slug={context.slug} categories={context.categories} defaultCategory={composeIn ?? category} canModerate={context.canModerate} author={me} unnamed={!session.user.name?.trim()} defaultOpen={Boolean(composeIn || seed)} seed={seed ?? undefined} people={people} />}
    </div>
    <WarningAlerts slug={context.slug} warnings={warnings} />
    <nav aria-label={t("categories")} className="cp-scroll">{chips.map((c) => <Link key={c.id ?? "all"} href={href({ category: c.id })} prefetch={false} aria-current={category === c.id ? "page" : undefined} className={cn("cp-btn cp-chip", category === c.id && "cp-active")}>{c.id ? c.name : tp("all")}</Link>)}</nav>
    {context.mutedUntil && <Alert className="mb-4"><AlertDescription>{t("mutedUntil", { date: format.dateTime(context.mutedUntil, takesPlace(context.mutedUntil, zone ?? "UTC", zone) as DateTimeFormatOptions) })}</AlertDescription></Alert>}
    {posts.length === 0 ? <Empty icon="forum" title={tp("emptyTitle")} desc={tp("emptyBody")} />
      : posts.map((post) => <PhonePostCard key={post.id} slug={context.slug} menu={menuFor(post)}
        post={{ id: post.id, title: post.title, excerpt: post.excerpt, authorId: post.authorId, authorName: forumAuthorName(t, post.authorId, post.authorName), pinned: post.pinned, likes: post.likes, liked: post.liked, likesOff: post.likesOff, comments: post.comments,
          when: format.relativeTime(post.createdAt, now), category: categoryName(post.categoryId)?.name ?? "" }} />)}
    {(page > 1 || hasMore) && <nav aria-label={tp("pages")} className="cp-between" style={{ marginTop: 6 }}>
      {page > 1 ? <Link href={href({ page: page - 1 })} prefetch={false} className="cp-btn cp-secondary"><Ic name="back" />{tp("newer")}</Link> : <span />}
      {hasMore ? <Link href={href({ page: page + 1 })} prefetch={false} className="cp-btn cp-secondary">{tp("older")}<Ic name="right" /></Link> : <span />}
    </nav>}
  </div>;
  return <>{phone}<div data-surface="sunken" className="min-w-0 p-4 lg:p-6 max-lg:hidden">
    <ComputerVersion phoneDevice={onPhone}>
    <section className="mx-auto w-full min-w-0 space-y-4 lg:max-w-2xl" aria-labelledby="forum-title">
      <h2 id="forum-title" className="sr-only">{category ? categoryName(category)?.name : t("allPosts")}</h2>
      <WarningAlerts slug={context.slug} warnings={warnings} />
      {/* Phones (Eden 25, founder 11 Dec 2026): the feed starts with the filter row; notification choices live in the bell, so no welcome card. */}
      {!context.welcome.dismissed && <div className="max-lg:hidden"><WelcomeCard slug={context.slug} message={context.welcome.message} introCategoryId={context.welcome.introCategoryId} prefs={context.prefs} hasRules={context.rulesList.length > 0} /></div>}
      <ForumPhoneFilters sortLabel={t("sort")} sortCurrent={t("sortCurrent", { sort: t(`sorts.${sort}`) })} categoriesLabel={t("categories")}
        sorts={(["new", "best"] as const).map((s) => ({ id: s, label: t(`sorts.${s}`), href: href({ sort: s }), active: sort === s }))}
        chips={chips.map((c) => ({ id: c.id ?? "all", label: c.emoji ? `${c.emoji} ${c.id ? c.name : t("all")}` : (c.id ? c.name : t("all")), href: href({ category: c.id }), active: category === c.id }))} />
      <div className="flex gap-2 items-start max-lg:hidden">
        <div className="min-w-0 flex-1">
          <CategoryPills label={t("categories")} hostsOnlyLabel={t("hostsOnly")} categories={chips.map((c) => ({ key: c.id ?? "all", label: c.name, emoji: c.emoji, hostsOnly: c.hostsOnly, href: href({ category: c.id }), active: category === c.id }))} />
        </div>
        <ChipRow label={t("sort")} labelHidden className="mx-0 shrink-0 self-start px-0 sm:self-auto lg:flex-nowrap"
          chips={(["new", "best"] as const).map((s) => ({ id: s, label: t(`sorts.${s}`), active: sort === s, href: href({ sort: s }) }))} />
      </div>
      {canPost && <PostComposer key={composeIn ?? "new"} openOn="desktop" slug={context.slug} categories={context.categories} defaultCategory={composeIn ?? category}
        canModerate={context.canModerate} author={me} unnamed={!session.user.name?.trim()} defaultOpen={Boolean(composeIn || seed)} seed={seed ?? undefined} people={people} />}
      {context.mutedUntil && <Alert><AlertDescription>{t("mutedUntil", { date: format.dateTime(context.mutedUntil, takesPlace(context.mutedUntil, zone ?? "UTC", zone) as DateTimeFormatOptions) })}</AlertDescription></Alert>}
      {posts.length === 0 ? <EmptyState illustration="emptyCommunity" title={t("empty")} />
        : <ul className="space-y-4">{posts.map((post, index) => <li key={post.id}>
          {post.pinned && index === 0 && <p className="mb-2 text-sm text-muted-foreground lg:hidden" data-forum-pinned="">{t("pinned")}</p>}<PostCard slug={context.slug} post={post} category={categoryName(post.categoryId)}
          menu={<PostMenu slug={context.slug} copyHref={communityPostLink(context.slug, post.id)} post={{ id: post.id, title: post.title, pinned: post.pinned, held: post.held, harvestHidden: post.harvestHidden }} isAuthor={post.authorId === session.user.id} canModerate={context.canModerate} saved={saved.has(post.id)} />} /></li>)}</ul>}
      {(page > 1 || hasMore) && <div className="pt-2"><ForumPager label={t("pages")} newer={{ label: t("newer"), href: page > 1 ? href({ page: page - 1 }) : null }}
        older={{ label: t("older"), href: hasMore ? href({ page: page + 1 }) : null }} /></div>}
    </section>
    </ComputerVersion>
  </div></>;
}
