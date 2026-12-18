import Link from "next/link";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communityChatEnabled, chatState } from "@/server/community-chat";
import { channelPreviews } from "@/server/community-phone";
import { forumContext, listPosts } from "@/server/community-forum";
import { listEvents, eventsEnabled } from "@/server/events";
import { serverNow, upcomingRange } from "@/server/event-page";
import { communityPhoneCached } from "@/server/community-phone-cache";
import { Empty, Ic, Row, Section } from "./ui";
import { DateBox, Hero, ProductCard, type ProductLabels } from "./parts";
import { PostCard } from "./post-card";
import { InfoRows, ProfileRow } from "./about-actions";
import { communityPhone } from "@/lib/theme-registry";
import type { EventItem } from "@/lib/event-view";
import type { ShelfItem } from "@/server/community-shelf";


/** Product labels for the cards (the mockup's eyebrow, Included and meta line). */
export async function productLabels(): Promise<ProductLabels> {
  const t = await getTranslations("CommunityPhone.overview");
  return { included: t("included"), kind: (kind) => t(kind), meta: (item: ShelfItem) => item.kind === "course"
    // Lesson counts are shared only with enrolled members (the shelf's own rule); everyone else sees the item's summary.
    ? (item.enrolled && (item.lessonCount ?? 0) > 0 ? ((item.completedCount ?? 0) > 0 ? t("lessonsDone", { done: item.completedCount ?? 0, total: item.lessonCount ?? 0 }) : t("lessons", { count: item.lessonCount ?? 0 })) : item.summary)
    : item.summary || t("fileGuide") };
}

export async function OverviewScreen({ userId, slug }: { userId: string; slug: string }) {
  const db = getDb(), t = await getTranslations("CommunityPhone.overview"), format = await getFormatter(), locale = await getLocale();
  const ctx = await forumContext(db, userId, slug), phone = await communityPhoneCached(db, userId, slug);
  if (!ctx || !phone) return null;
  const now = serverNow();
  const [posts, events, state, labels] = await Promise.all([
    listPosts(db, userId, slug, {}).then((result) => result.posts, () => []),
    eventsEnabled() ? listEvents(db, userId, ctx.tenantId, upcomingRange(now)).then((list) => list as EventItem[], () => [] as EventItem[]) : Promise.resolve([] as EventItem[]),
    communityChatEnabled() && ctx.chatEnabled ? chatState(db, userId, slug).catch(() => null) : Promise.resolve(null),
    productLabels(),
  ]);
  const channels = state && "channels" in state ? state.channels.filter((channel) => !channel.archived).slice(0, 2) : [];
  const previews = await channelPreviews(db, userId, slug, channels.map((channel) => channel.id));
  const event = events.find((item) => item.status === "published") ?? null, post = posts[0] ?? null;
  const base = `/communities/${encodeURIComponent(slug)}`, time = (value: string, timeZone: string) => new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false, timeZone }).format(new Date(value));
  const category = post ? ctx.categories.find((item) => item.id === post.categoryId)?.name ?? "" : "";
  return <div className="cp cp-main" data-community-overview="">
    <Hero slug={slug} name={ctx.name} description={ctx.description} members={phone.members} cover={phone.cover}
      labels={{ joined: t("joined"), invite: t("invite"), members: t("membersLabel", { count: phone.memberCount }), membersSheet: t("membersLabel", { count: phone.memberCount }) }} />
    <Section title={t("featured")} right={<Link href={`${base}/products`} prefetch={false} className="cp-btn cp-link">{t("viewAll")}<Ic name="right" /></Link>} />
    {phone.products.length ? <div className="cp-rail">{phone.products.slice(0, 12).map((item) => <ProductCard key={item.id} item={item} labels={labels} />)}</div>
      : <Empty icon="box" title={t("noFeatured")} desc={t("noFeaturedBody")} />}
    {event && <>
      <Section title={t("upcoming")} right={<Link href={`${base}/events`} prefetch={false} className="cp-btn cp-link">{t("allEvents")}</Link>} />
      <div className="cp-card"><Link href={`${base}/events/${event.id}`} prefetch={false} className="cp-item cp-btn">
        <DateBox startsAt={event.startsAt} timeZone={event.timeZone} locale={locale} />
        <span className="cp-grow"><strong>{event.title}</strong><small className="cp-small">{t("eventTime", { time: `${time(event.startsAt, event.timeZone)}–${time(event.endsAt, event.timeZone)}` })}</small></span><Ic name="right" /></Link></div>
    </>}
    {post && <>
      <Section title={t("latest")} right={<Link href={`${base}/forum`} prefetch={false} className="cp-btn cp-link">{t("forum")}<Ic name="right" /></Link>} />
      <PostCard slug={slug}
        post={{ id: post.id, title: post.title, excerpt: post.excerpt, authorId: post.authorId, authorName: post.authorName ?? t("unnamed"), pinned: post.pinned, likes: post.likes, liked: post.liked, likesOff: post.likesOff, comments: post.comments,
          when: format.relativeTime(post.createdAt, now), category }} />
    </>}
    {channels.length > 0 && <>
      <Section title={t("conversation")} />
      <div className="cp-card">{channels.map((channel, index) => <Link key={channel.id} href={`${base}/chat?channel=${channel.id}`} prefetch={false} className="cp-item cp-btn">
        <span className="cp-tile" style={{ background: communityPhone.channels[index % 5][0], color: communityPhone.channels[index % 5][1] }}><Ic name={index === 1 ? "heart" : "chat"} /></span>
        <span className="cp-grow"><strong>{channel.name}</strong><small className="cp-small">{previews[channel.id] ?? t("noMessages")}</small></span>
        {channel.unread > 0 ? <span className="cp-badge">{channel.unread}</span> : <Ic name="right" />}</Link>)}</div>
    </>}
  </div>;
}

export async function AboutScreen({ userId, slug }: { userId: string; slug: string }) {
  const db = getDb(), t = await getTranslations("CommunityPhone.about"), o = await getTranslations("CommunityPhone.overview"), roles = await getTranslations("CommunityEditor.roles");
  const ctx = await forumContext(db, userId, slug), phone = await communityPhoneCached(db, userId, slug);
  if (!ctx || !phone) return null;
  const hosts = phone.members.filter((member) => ["owner", "admin"].includes(member.role)).slice(0, 4);
  const base = `/communities/${encodeURIComponent(slug)}`;
  return <div className="cp cp-main" data-community-about="">
    <Hero slug={slug} name={ctx.name} description={ctx.description} members={phone.members} cover={phone.cover}
      labels={{ joined: o("joined"), invite: o("invite"), members: o("membersLabel", { count: phone.memberCount }), membersSheet: o("membersLabel", { count: phone.memberCount }) }} />
    <Section title={t("little")} />
    <div className="cp-card cp-pad">
      {ctx.description && <p className="cp-p" style={{ whiteSpace: "pre-line" }}>{ctx.description}</p>}
      <div className="cp-info"><Ic name="people" />{t("free", { count: phone.memberCount })}</div>
      <div className="cp-info"><Ic name="box" />{t("attached", { count: phone.products.length })}</div>
    </div>
    {hosts.length > 0 && <><Section title={t("hosts")} /><div className="cp-card">{hosts.map((member) => <ProfileRow key={member.userId} member={member} label={roles(member.role as "owner")} />)}</div></>}
    <Section title={t("inside")} />
    <div className="cp-card">
      {communityChatEnabled() && ctx.chatEnabled && <Row icon="chat" title={t("insideChat")} desc={t("insideChatDesc")} href={`${base}/chat`} />}
      <Row icon="forum" title={t("insideForum")} href={`${base}/forum`} />
      {eventsEnabled() && <Row icon="calendar" title={t("insideEvents")} href={`${base}/events`} />}
      <Row icon="box" title={t("insideLearning")} href={`${base}/products`} />
    </div>
    <Section title={t("information")} />
    <div className="cp-card" data-about-information=""><InfoRows /></div>
  </div>;
}

