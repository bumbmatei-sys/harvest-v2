import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { noteRecentOpen } from "@/server/recent-open";
import { getWorkspace } from "@/server/workspaces";
import { getCommunity, listCategories, listCommunityMembers, listInvites } from "@/server/communities";
import { communitiesEnabled } from "@/server/communities-mode";
import { listApplications } from "@/server/community-applications";
import { AccessError, can } from "@/server/permissions";
import { AccessState } from "@/components/access-state";
import { chatChannelSettings, communityChatEnabled } from "@/server/community-chat";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { listMyListings } from "@/server/discover/owner";
import { CommunityEditor } from "@/components/communities/community-editor";
import { communityTakedownFor } from "@/server/community-takedown";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listCommunityShelf } from "@/server/free-catalog";
import { communityLiveEnabled, listLiveEvents } from "@/server/community-live";
import { docsEnabled } from "@/server/docs-access";

export default async function CommunityEditPage({ params }: { params: Promise<{ tenantId: string; communityId: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession(), { tenantId, communityId } = await params;
  if (!z.uuid().safeParse(tenantId).success || !z.uuid().safeParse(communityId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  // Speed (Phase 8, 14 Dec): the reads start together instead of one after another (each still runs its own access-checked transaction). The
  // ministry and the community first; then, once the role is known, everything the editor shows.
  const [workspace, community] = await Promise.all([getWorkspace(db, session.user.id, tenantId).catch(denied),
    getCommunity(db, session.user.id, tenantId, communityId).catch(denied)]);
  if (!workspace) return <AccessState />;
  if (!community) return <AccessState />;
  noteRecentOpen(session.user.id, tenantId, "community", communityId);
  const writable = can(workspace.role, "communities:manage");
  const discoverOpen = discoverGateOpen();
  const [members, invites, applications, categories, chat, listings, shelfItems, liveEvents, takedown] = await Promise.all([
    // Only managers see the roster; an access change between the reads shows an empty roster rather than an error page.
    writable ? listCommunityMembers(db, session.user.id, tenantId, communityId).catch(denied) : null,
    writable ? listInvites(db, session.user.id, tenantId, communityId).catch(denied) : null,
    writable ? listApplications(db, session.user.id, tenantId, communityId).catch(denied) : null,
    listCategories(db, session.user.id, tenantId, communityId).catch(denied),
    writable && communityChatEnabled() ? chatChannelSettings(db, session.user.id, tenantId, communityId).catch(denied) : null,
    // The Discover card's listing is read here, so the editor (and its live preview) makes no request of its own on load.
    discoverOpen ? listMyListings(db, session.user.id, tenantId, discoverRouteDeps()).catch(denied) : null,
    // C13/C16: the ministry's published courses and products with this community's links; changing them needs catalogue rights.
    freeCatalogEnabled() ? listCommunityShelf(db, session.user.id, tenantId, communityId).catch(denied) : null,
    // Community Live L2: the community's streams (drafts included for managers) while the Live gate is on (never in production).
    communityLiveEnabled() ? listLiveEvents(db, session.user.id, community.slug).catch(denied) : null,
    // 0184: whether Harvest staff paused it; only owners and admins can read the reason (row security), everyone else reads "not paused".
    communityTakedownFor(db, session.user.id, tenantId, communityId).catch(denied),
  ]);
  const listing = listings?.items.find((item) => item.type === "community" && item.id === communityId);
  const shelf = shelfItems ? { tenantId, items: shelfItems, writable: can(workspace.role, "catalog:manage") } : null;
  // Sermon notes are chosen from the ministry's documents, so only where documents are on.
  const live = liveEvents ? { events: liveEvents, writable, notesTenant: docsEnabled() ? tenantId : null } : null;
  return <CommunityEditor live={live} harvestPause={takedown?.hidden ? { reason: takedown.reason, appeal: takedown.appeal } : null} chat={chat} shelf={shelf} initial={community} members={members ?? []} invites={invites ?? []} applications={applications} categories={categories ?? []} host={workspace.name}
    endpoint={`/api/workspaces/${tenantId}/communities/${communityId}`} listHref={`/workspaces/${tenantId}/communities`} writable={writable} discoverTenant={discoverOpen ? tenantId : undefined} discoverListing={listing} />;
}
