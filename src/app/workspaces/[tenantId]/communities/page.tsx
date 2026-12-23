import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { activeMemberCounts, listCommunities } from "@/server/communities";
import { communitiesEnabled } from "@/server/communities-mode";
import { communityPictureSrc } from "@/server/community-pictures";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import { CommunitiesTable, JoinedCommunitiesTable } from "@/components/communities/communities-table";
import { ViewPills } from "@/components/phone-nav/view-pills";
import { PhoneListHead, phoneListFlat } from "@/components/phone-nav/phone-list-head";
import { myCommunities } from "@/server/community-joining";
import { CreateCommunityDialog } from "@/components/communities/create-community-dialog";

// Created | Joined (founder, 6 Dec 2026): Created is the ministry's own communities; Joined is every community the signed-in person belongs to, from any
// ministry, each opening inside the ministry shell on the desktop (its own shell on phones). On phones the views are pills in the shared list header
// (PhoneListHead: search with the round add button, the Created and Joined pills, the count).
export default async function CommunitiesPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ view?: string | string[] }> }) {
  if (!communitiesEnabled()) notFound();
  const t = await getTranslations("CommunitiesPage"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const workspace = await getWorkspace(getDb(), session.user.id, tenantId).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!workspace) return <AccessState />;
  const joined = (await searchParams).view === "joined", manage = can(workspace.role, "communities:manage"), v = await getTranslations("ViewPills"), root = `/workspaces/${tenantId}/communities`;
  const views = <ViewPills id="communities-views" label={v("communitiesLabel")} items={[
    { id: "created", href: root, label: v("created"), active: !joined }, { id: "joined", href: `${root}?view=joined`, label: v("joined"), active: joined }]} />;
  const head = <div {...phoneListFlat} className="flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1></div>
    {manage && !joined && <div className="phone-list:hidden"><CreateCommunityDialog tenantId={tenantId} /></div>}
  </div>;
  const phoneViews = { created: root, joined: `${root}?view=joined`, active: joined ? "joined" as const : "created" as const };
  if (joined) return <PhoneListHead className="min-w-0 space-y-6">{head}{views}
    <JoinedCommunitiesTable communities={(await myCommunities(getDb(), session.user.id)).joined} explore={`/workspaces/${tenantId}/discover?type=community`} openBase={`${root}/joined`} views={phoneViews} /></PhoneListHead>;
  const communities = await listCommunities(getDb(), session.user.id, tenantId);
  // Member counts are read on the manage path only, with groups of 1 to 4 already withheld; others see no count.
  const counts: Record<string, number | null> = manage && communities.length ? await activeMemberCounts(getDb(), session.user.id, tenantId, communities.map(({ id }) => id)).catch(() => ({})) : {};
  return <PhoneListHead className="min-w-0 space-y-6">
    {head}{views}
    <CommunitiesTable tenantId={tenantId} manage={manage} views={phoneViews} communities={communities.map(({ id, name, status, visibility, pictureFileId, updatedAt }) => ({ id, name, status, visibility, memberCount: counts[id] ?? null, updatedAt: updatedAt.toISOString(), picture: communityPictureSrc(tenantId, id, pictureFileId) }))} />
  </PhoneListHead>;
}
