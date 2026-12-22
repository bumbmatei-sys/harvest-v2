import { getTranslations } from "next-intl/server";
import { Bell, CalendarDays, Church, GraduationCap, HeartHandshake, MessageSquare, Newspaper, NotebookPen, UsersRound } from "lucide-react";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { joinedCommunities } from "@/server/community-joining";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning, listMyNotes } from "@/server/free-catalog";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { followedMinistries } from "@/server/follows";
import { followedActivity } from "@/server/followed-feed";
import { freeCreateOptions } from "@/server/free-create";
import { pageSession } from "@/server/page-session";
import { listPersonalActivity } from "@/server/personal-activity";
import { getFormatter } from "next-intl/server";
import { parseActivityKind, personalActivity, personalActivityKinds, type PersonalActivityRow } from "@/lib/personal-home";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ChipRow } from "@/components/discover/discover-chips";
import { MarkActivityRead } from "@/components/account/mark-activity-read";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/empty-state";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

const icons = { note: NotebookPen, ownNote: NotebookPen, course: GraduationCap, community: UsersRound, church: Church, prayer: HeartHandshake, reminder: Bell,
  feedPost: Newspaper, feedEvent: CalendarDays, feedCourse: GraduationCap, feedReply: MessageSquare } as const;

/**
 * Home > Overview > Activity on the free app (FA-8; prototype "Your activity"): the person's own lesson notes, course progress, notes, prayers,
 * reminders and follows (named by kind, never by what they wrote) and the communities they belong to, plus new public posts, events and courses from
 * followed ministries and replies to them, with All, Ministries and Communities chips (the page URL is the state) and "Mark all read". Assembled from
 * reads that already exist; nothing is copied into a feed table. No scores and no heading paragraph (phone rule).
 */
export default async function PersonalActivityPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const session = await pageSession("personal"), db = getDb(), kind = parseActivityKind((await searchParams).kind);
  const t = await getTranslations("PersonalHome.activity"), brand = (await getTranslations("Invitations"))("personalBrand");
  const catalog = freeCatalogEnabled();
  const [own, notes, courses, communities, create, feed, followed] = await Promise.all([catalog ? listPersonalActivity(db, session.user.id) : [], catalog ? listMyNotes(db, session.user.id) : [], catalog ? listMyLearning(db, session.user.id) : [],
    communitiesEnabled() ? joinedCommunities(db, session.user.id) : [], freeCreateOptions(db, session.user.id), followedActivity(db, session.user.id, kind), churchDirectoryListingEnabled() ? followedMinistries(db, session.user.id) : []]);
  // A follow row names the ministry; one whose page is gone says so.
  const ministryName = new Map(followed.map((ministry) => [`church-${ministry.tenantId}`, ministry.name]));
  const rows = personalActivity({ notes, courses, communities, own, feed: feed.items }, kind), format = await getFormatter();
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "home", page: "activity", signedIn: true, name: session.user.name, returnTo: "/account/activity", create };
  const on = (at: string) => format.dateTime(new Date(at), { day: "numeric", month: "short" });
  const meta = (row: PersonalActivityRow) => row.kind === "note" ? (row.course ? t("noteIn", { course: row.course }) : t("note"))
    : row.kind === "course" ? t("lessons", { count: row.completed }) : row.kind === "community" ? t("member")
    : "from" in row ? t(row.kind, { from: row.from, date: on(row.at) }) : on(row.at);
  const title = (row: PersonalActivityRow) => {
    if ("title" in row) return row.title || t("untitled");
    if (row.kind !== "church") return t(`own.${row.kind}`);
    const name = ministryName.get(row.key);
    return name ? t("followedNamed", { name }) : t("followedGone");
  };
  return <DiscoverFrame signedIn tab="home" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4" data-personal-activity="">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        {feed.items.some((item) => item.unread) && <MarkActivityRead />}
      </div>
      <ChipRow label={t("filters")} labelHidden className="compact-chips mx-0 px-0" chips={personalActivityKinds.map((id) => ({
        id, label: t(id), active: kind === id, href: id === "all" ? "/account/activity" : `/account/activity?kind=${id}` }))} />
      {rows.length ? <PhoneItemList label={t("title")} items={rows.map((row) => {
        const Icon = icons[row.kind];
        return { id: row.key, icon: <Icon aria-hidden="true" />, title: title(row), meta: meta(row), data: { "data-activity-row": row.kind },
          ...("unread" in row && row.unread ? { badge: <Badge>{t("unread")}</Badge> } : {}),
          ...(row.href ? { href: row.href } : {}) };
      })} /> : <EmptyState illustration="emptyFiles" size="compact" title={t("empty")} />}
    </div>
  </DiscoverFrame>;
}
