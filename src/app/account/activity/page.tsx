import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { joinedCommunities } from "@/server/community-joining";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning, listMyNotes } from "@/server/free-catalog";
import { freeCreateOptions } from "@/server/free-create";
import { pageSession } from "@/server/page-session";
import { churchDirectoryListingEnabled } from "@/server/church-directory";
import { listPersonalActivity } from "@/server/personal-activity";
import { getFormatter } from "next-intl/server";
import { parseActivityKind, personalActivity, personalActivityKinds, type PersonalActivityRow } from "@/lib/personal-home";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { ActivityList } from "@/components/home/activity-list";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Each kind wears its app's tile colour, as on the other personal lists. */
const apps = { note: "notes", ownNote: "notes", course: "learning", community: "communities", church: "churches", prayer: "prayer", reminder: "calendar" } as const;

/**
 * Home > Overview > Activity on the free app (FA-8; prototype "Your activity"): the person's own lesson notes and course progress, newest first, then
 * their own notes, prayers, reminders and followed churches (named by kind, never by what they wrote), and the communities they belong to, with All, Learning,
 * Community and Notes chips (the page URL is the state). Assembled from reads that already exist (My notes, My learning, joined communities, personal activity); no feed table and nobody else's activity. No heading paragraph (phone rule).
 */
export default async function PersonalActivityPage({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const session = await pageSession("personal"), db = getDb(), kind = parseActivityKind((await searchParams).kind);
  const t = await getTranslations("PersonalHome.activity"), brand = (await getTranslations("Invitations"))("personalBrand");
  const catalog = freeCatalogEnabled();
  const [own, notes, courses, communities, create] = await Promise.all([catalog ? listPersonalActivity(db, session.user.id) : [], catalog ? listMyNotes(db, session.user.id) : [], catalog ? listMyLearning(db, session.user.id) : [],
    communitiesEnabled() ? joinedCommunities(db, session.user.id) : [], freeCreateOptions(db, session.user.id)]);
  // A followed church links to the directory, so it is left out while the directory is off.
  const rows = personalActivity({ notes, courses, communities, own: churchDirectoryListingEnabled() ? own : own.filter((item) => item.type !== "church") }, kind), format = await getFormatter();
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "home", page: "activity", signedIn: true, name: session.user.name, returnTo: "/account/activity", create };
  const on = (at: string) => format.dateTime(new Date(at), { day: "numeric", month: "short" });
  const meta = (row: PersonalActivityRow) => row.kind === "note" ? (row.course ? t("noteIn", { course: row.course }) : t("note"))
    : row.kind === "course" ? t("lessons", { count: row.completed }) : row.kind === "community" ? t("member") : on(row.at);
  const title = (row: PersonalActivityRow) => "title" in row ? row.title || t("untitled") : t(`own.${row.kind}`);
  return <DiscoverFrame signedIn tab="home" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4" data-personal-activity="">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <ChipRow label={t("filters")} labelHidden className="mx-0 px-0" chips={personalActivityKinds.map((id) => ({
        id, label: t(id), active: kind === id, href: id === "all" ? "/account/activity" : `/account/activity?kind=${id}` }))} />
      {rows.length ? <ActivityList label={t("title")} rows={rows.map((row) => ({ id: row.key, kind: row.kind, app: apps[row.kind], title: title(row), meta: meta(row), href: row.href ?? undefined }))} />
        : <EmptyState illustration="emptyFiles" size="compact" title={t("empty")} />}
    </div>
  </DiscoverFrame>;
}
