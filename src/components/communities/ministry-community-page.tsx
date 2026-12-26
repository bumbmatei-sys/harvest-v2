import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { AccessError } from "@/server/permissions";
import { communitiesEnabled } from "@/server/communities-mode";
import { forumContext } from "@/server/community-forum";
import { getPublicCommunity } from "@/server/community-joining";
import { publicCommunityPicture, publicCommunityPictureSrc } from "@/server/community-pictures-public";
import { publicReadCharge } from "@/server/public-read-limit";
import { communityCanJoin } from "@/lib/editor-preview";
import { uuidInput } from "@/lib/contact-input";
import { communityEmbedBase, type EmbedOrigin } from "@/lib/community-embed";
import { CommunityMemberFrame } from "@/components/communities/community-member-frame";
import { CommunityEmbedScope } from "@/components/communities/community-embed";
import { CommunityPageView } from "@/components/communities/community-page-view";
import { JoinDialog } from "@/components/communities/join-dialog";
import { CommunityHarvestReport } from "@/components/communities/harvest-report";
import ForumPage from "@/app/communities/[slug]/(member)/forum/page";
import PostPage from "@/app/communities/[slug]/(member)/posts/[postId]/page";
import ClassroomPage from "@/app/communities/[slug]/(member)/classroom/page";
import EventsPage from "@/app/communities/[slug]/(member)/events/page";
import EventPage from "@/app/communities/[slug]/(member)/events/[eventId]/page";
import PointsPage from "@/app/communities/[slug]/(member)/points/page";
import ChallengePage from "@/app/communities/[slug]/(member)/points/challenges/[challengeId]/page";
import MembersPage from "@/app/communities/[slug]/(member)/members/page";
import MemberProfilePage from "@/app/communities/[slug]/(member)/members/[userId]/page";
import ProductsPage from "@/app/communities/[slug]/(member)/products/page";
import AboutPage from "@/app/communities/[slug]/(member)/about/page";
import ModerationPage from "@/app/communities/[slug]/(member)/moderation/page";

export type MinistryCommunityProps = { params: Promise<{ tenantId: string; slug: string; path?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
type Screen = (props: { params: Promise<Record<string, string>>; searchParams: Promise<Record<string, string | undefined>> }) => Promise<React.ReactNode>;
const screen = (page: unknown) => page as Screen;

/** The community's own member screens by address: one fixed segment, or a segment and one id. Anything else answers 404. */
const screens: Record<string, Screen> = {
  forum: screen(ForumPage), classroom: screen(ClassroomPage), events: screen(EventsPage), points: screen(PointsPage),
  members: screen(MembersPage), products: screen(ProductsPage), about: screen(AboutPage), moderation: screen(ModerationPage),
};
const detail: Record<string, { page: Screen; id: string; under?: string }> = {
  posts: { page: screen(PostPage), id: "postId" }, events: { page: screen(EventPage), id: "eventId" }, members: { page: screen(MemberProfilePage), id: "userId" },
  points: { page: screen(ChallengePage), id: "challengeId", under: "challenges" },
};
export function resolveScreen(path: readonly string[]): { page: Screen; params: Record<string, string> } | null {
  const [section, a, b, ...rest] = path;
  if (rest.length || section === undefined) return null;
  if (a === undefined) return Object.hasOwn(screens, section) ? { page: screens[section], params: {} } : null;
  const entry = Object.hasOwn(detail, section) ? detail[section] : undefined;
  if (!entry) return null;
  if (entry.under) return a === entry.under && b !== undefined ? { page: entry.page, params: { [entry.id]: b } } : null;
  return b === undefined ? { page: entry.page, params: { [entry.id]: a } } : null;
}

const memberOf = async (user: string, tenantId: string) => uuidInput.safeParse(tenantId).success
  && await getWorkspace(getDb(), user, tenantId).then(() => true, (error: unknown) => { if (error instanceof AccessError) return false; throw error; });
const pageCharge = cache(async () => publicReadCharge(await headers(), "community-page"));

/**
 * A community from any ministry opened inside the ministry app (founder, 6 Dec 2026): from the ministry's Discover or from Communities > Joined, on the
 * desktop, the community's own screens sit in the ministry shell with its sidebar. Members of the viewing ministry only (anyone else: 404). The
 * community's own rules are unchanged: its public page and join step as anyone sees them, and the member screens through the same member frame
 * (active members only). Phones open the community's own address, as before.
 */
export async function MinistryCommunityPage({ params, searchParams }: MinistryCommunityProps, origin: EmbedOrigin) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession(), { tenantId, slug, path = [] } = await params;
  if (!await memberOf(session.user.id, tenantId)) notFound();
  const base = communityEmbedBase(tenantId, origin, slug), joined = communityEmbedBase(tenantId, "joined", slug), query = await searchParams;
  // Once joined, a community lives under Communities only: an address under Discover moves there, so one menu entry is marked.
  if (origin === "discover" && await forumContext(getDb(), session.user.id, slug)) {
    const flat = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (value === undefined ? [] : [value].flat().map((item) => [key, item])))).toString();
    redirect(`${path.length ? [joined, ...path.map(encodeURIComponent)].join("/") : joined}${flat ? `?${flat}` : ""}`);
  }
  if (path.length) {
    const found = resolveScreen(path);
    if (!found) notFound();
    const flat = Object.fromEntries(Object.entries(query).map(([key, value]) => [key, Array.isArray(value) ? value[0] : value]));
    const body = await found.page({ params: Promise.resolve({ slug, ...found.params }), searchParams: Promise.resolve(flat) });
    return <CommunityMemberFrame user={session.user.id} slug={slug} embed={{ base }}>{body}</CommunityMemberFrame>;
  }
  // The community's page: a member goes to its forum; anyone else sees the public page and the join step (the same read and limit as its own address).
  if (await forumContext(getDb(), session.user.id, slug)) redirect(`${base}/forum`);
  const t = await getTranslations("CommunityPage");
  if ((await pageCharge()).limited) return <CommunityEmbedScope slug={slug} base={base}><h1 className="sr-only">{t("busy")}</h1><p role="status" className="text-sm text-muted-foreground">{t("busy")}</p></CommunityEmbedScope>;
  const community = await getPublicCommunity(getDb(), slug);
  if (!community) notFound();
  const picture = publicCommunityPictureSrc(community.slug, (await publicCommunityPicture(getDb(), community.slug).catch(() => null))?.id);
  const canJoin = communityCanJoin({ invited: false, allowOpen: community.allowOpen, allowApply: community.allowApply });
  return <CommunityEmbedScope slug={community.slug} base={base}>
    <CommunityPageView className="mx-auto max-w-xl" data={{ slug: community.slug, joining: community.allowApply ? "apply" : community.allowOpen ? "open" : "invite", name: community.name, tagline: community.tagline, description: community.description, rulesList: community.rulesList, hostName: community.hostName, picture }}
      join={canJoin ? <JoinDialog slug={community.slug} name={community.name} rules={community.rulesList} rulesVersion={community.rulesVersion}
        questions={community.joinQuestions} questionsVersion={community.questionsVersion} apply={community.allowApply} signedIn signInHref={base} memberHref={`${joined}/forum`} />
        : <p className="text-sm text-muted-foreground">{t("closed")}</p>} />
    <div className="mt-6 flex justify-end border-t pt-2"><CommunityHarvestReport slug={community.slug} /></div>
  </CommunityEmbedScope>;
}

// Static metadata: no community read here, so the head cannot bypass the page's read charge and membership check.
export function ministryCommunityMetadata() {
  return { referrer: "no-referrer" as const, robots: { index: false, follow: false } };
}
