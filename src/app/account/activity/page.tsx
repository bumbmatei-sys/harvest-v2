import { getTranslations } from "next-intl/server";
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
import { dueEventReminders } from "@/server/my-events";
import { listReminderTitles } from "@/server/personal-reminders";
import { getFormatter } from "next-intl/server";
import { parseActivityKind, personalActivity, personalActivityKinds, type PersonalActivityRow } from "@/lib/personal-home";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ChipRow } from "@/components/discover/discover-chips";
import { MarkActivityRead } from "@/components/account/mark-activity-read";
import { EmptyState } from "@/components/empty-state";
import { ActivityList } from "@/components/home/activity-list";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { AccountPhoneHeader } from "@/components/account/account-phone-header";
import { FreePhoneDock, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("activity") }; }

/** Each kind wears its app's tile colour, as on the other personal lists. */
const apps = { note: "notes", ownNote: "notes", course: "learning", community: "communities", church: "churches", prayer: "prayer", reminder: "reminder",
  eventReminder: "reminder", feedPost: "churches", feedEvent: "calendar", feedCourse: "learning", feedReply: "communities" } as const;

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
  const [own, notes, courses, communities, create, feed, followed, reminders] = await Promise.all([catalog ? listPersonalActivity(db, session.user.id) : [], catalog ? listMyNotes(db, session.user.id) : [], catalog ? listMyLearning(db, session.user.id) : [],
    communitiesEnabled() ? joinedCommunities(db, session.user.id) : [], freeCreateOptions(db, session.user.id), followedActivity(db, session.user.id, kind), churchDirectoryListingEnabled() ? followedMinistries(db, session.user.id) : [],
    dueEventReminders(db, session.user.id).catch(() => [])]);
  // A follow row names the ministry; one whose page is gone says so. A followed church links to the directory, so it is left out while the directory is off.
  const ministryName = new Map(followed.map((ministry) => [`church-${ministry.tenantId}`, ministry.name]));
  const rows = personalActivity({ notes, courses, communities, own: churchDirectoryListingEnabled() ? own : own.filter((item) => item.type !== "church"), feed: feed.items, reminders }, kind), format = await getFormatter();
  const reminderNames = new Map((catalog ? await listReminderTitles(db, session.user.id) : []).map((item) => [`reminder-${item.id}`, item.title]));
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "home", page: "activity", signedIn: true, name: session.user.name, returnTo: "/account/activity", create };
  const on = (at: string) => format.dateTime(new Date(at), { day: "numeric", month: "short" });
  const meta = (row: PersonalActivityRow) => row.kind === "note" ? (row.course ? t("noteIn", { course: row.course }) : t("note"))
    : row.kind === "course" ? t("lessons", { count: row.completed }) : row.kind === "community" ? t("member")
    : row.kind === "eventReminder" ? t("eventReminder", { when: format.dateTime(new Date(row.startsAt), { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: row.timeZone }) })
    : "from" in row ? t(row.kind, { from: row.from, date: on(row.at) }) : on(row.at);
  const title = (row: PersonalActivityRow) => {
    // A plain reminder is named by its own words: this screen is the person's alone (the activity API still carries no titles).
    if (row.kind === "reminder") return reminderNames.get(row.key) || t(`own.reminder`);
    if ("title" in row) return row.title || t("untitled");
    if (row.kind !== "church") return t(`own.${row.kind}`);
    const name = ministryName.get(row.key);
    return name ? t("followedNamed", { name }) : t("followedGone");
  };
  const back = (await getTranslations("AccountScreens"))("back"), mark = feed.items.some((item) => item.unread);
  return <DiscoverFrame signedIn tab="activity" titleAligned brand={brand} headerClassName="max-lg:hidden"
    mainClassName={`pt-0 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4" data-personal-activity="">
      <AccountPhoneHeader title={t("title")} backHref="/account/welcome" backLabel={back} action={mark ? <MarkActivityRead /> : undefined} />
      <div className="flex items-center justify-between gap-2 max-lg:sr-only">
        <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        {mark && <div className="max-lg:hidden"><MarkActivityRead /></div>}
      </div>
      <ChipRow label={t("filters")} labelHidden className="compact-chips mx-0 px-0" chips={personalActivityKinds.map((id) => ({
        id, label: t(id), active: kind === id, href: id === "all" ? "/account/activity" : `/account/activity?kind=${id}` }))} />
      {rows.length ? <ActivityList label={t("title")} rows={rows.map((row) => ({ id: row.key, kind: row.kind, app: apps[row.kind], title: title(row), meta: meta(row), href: row.href ?? undefined,
        unread: "unread" in row && row.unread ? t("unread") : undefined }))} />
        : <EmptyState illustration="emptyList" title={t("empty")} action={<Button asChild size="responsive"><Link href="/discover" prefetch={false}>{t("discover")}</Link></Button>} />}
    </div>
  </DiscoverFrame>;
}
