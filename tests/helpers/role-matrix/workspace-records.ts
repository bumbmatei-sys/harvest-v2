import { expect } from "vitest";
import { randomUUID } from "node:crypto";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  auditLogs, bioFiles, blogExternalDeliveries, blogExternalDestinations, blogExternalJobs, socialConnections, bioPages, churchNetworkLinks, communityPointsHiddenMembers, communityProductLinks, communityTakedownAppeals, discoverControls, events,
  discoverListings, ministryClosings, officeBookmarks, workspaceInvitations, ministerProfiles, ministerShortlists, inquiries, inquiryBlocks,
} from "@/db/schema";
import { permissionArea, roleToken, type AccessLevel } from "@/lib/access-areas";
import { can, type Permission } from "@/lib/permissions";
import { defaultBrand } from "@/lib/email/blocks";
import { templateDocument } from "@/lib/email/templates";
import { contentSources, type ContentPage, type ContentSource } from "@/lib/content-list";
import { writeCampaign } from "@/server/newsletter-campaigns/campaigns";
import { saveDraft } from "@/server/social/drafts";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { managers, permit, writers, type MatrixCase, type MatrixFixture } from "./cases";
import type { Actor } from "./fixture";
import { coverIntent, eventStorage } from "./event-storage";
import { seedMinister } from "./ministers";
import { getBioPage } from "@/server/link-in-bio";
import { confirmBioPhotoUpload, createBioPhotoUpload, setBioPhoto, type BioImageKind } from "@/server/link-in-bio-photo";
import { createCatalogItem, setCatalogState, setCommunityProductLink } from "@/server/free-catalog";
import { createWorkspace } from "@/server/workspaces";
import { createBlogPost } from "@/server/blog";
import { SOCIAL_TEST_CREDENTIAL } from "@/server/social-publish-gate";
import { credentialBinding, sealCredential } from "@/server/social/credential-envelope";
import { withTenant } from "@/server/tenancy";
import { useTestKeys as installTestKeys } from "../../integration/social-layer-fixture";
import { inviteMember } from "@/server/access";
import { requestChurchLink } from "@/server/church-network";
import { createCommunity } from "@/server/communities";
import { saveMinistryProfile } from "@/server/ministry-profile";
import { addBookmark } from "@/server/office-browser";
import { createService, saveServiceOrder } from "@/server/services";

const bioStorage = () => eventStorage();
/** A bio page with a photo, banner and gallery picture, and a listed course for Discover. */
export async function seedWorkspaceRecords({ admin, db, people }: MatrixFixture) {
  await getBioPage(db, people.owner, people.tenant);
  const picture = async (kind: BioImageKind) => {
    const { file } = await createBioPhotoUpload(db, people.owner, people.tenant, cover, bioStorage, kind);
    await confirmBioPhotoUpload(db, people.owner, people.tenant, file.id, bioStorage, kind);
    return file.id;
  };
  const photo = await picture("photo"), banner = await picture("cover"), gallery = await picture("gallery");
  const { version } = await setBioPhoto(db, people.owner, people.tenant, { fileId: photo, version: (await getBioPage(db, people.owner, people.tenant)).version }, "photo");
  await setBioPhoto(db, people.owner, people.tenant, { fileId: banner, version }, "cover");
  const course = await createCatalogItem(db, people.owner, people.tenant, { title: "Synthetic matrix course", slug: `matrix-${randomUUID()}`, kind: "course", visibility: "listed",
    lessons: [{ title: "Synthetic lesson", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Synthetic" }] }] } }] });
  await setCatalogState(db, people.owner, people.tenant, course.id, { version: course.version, state: "published" });
  const community = await createCommunity(db, people.owner, people.tenant, { name: "Synthetic matrix community", slug: `matrix-${randomUUID()}` });
  await admin.query("UPDATE communities SET status = 'published' WHERE id = $1", [community.id]);
  const logo = randomUUID();
  await admin.query("INSERT INTO files (id, tenant_id, owner_id, key, name, mime, size, checksum, status) VALUES ($1, $2, $3, $4, 'logo.png', 'image/png', 12, repeat('a', 64), 'ready')",
    [logo, people.tenant, people.owner, `workspaces/${people.tenant}/files/${logo}`]);
  await saveMinistryProfile(db, people.owner, people.tenant, { version: 0, published: true, fields: { name: { value: "Synthetic matrix church", visibility: "public" }, logo: { value: logo, visibility: "members" } }, locations: [] });
  // A third church for the network links, so the ministry from another tenant stays absent from every answer.
  const neighbourOwner = `matrix-neighbour-${randomUUID()}`;
  await admin.query("INSERT INTO users (id, name, email) VALUES ($1, $1, $1 || '@example.invalid')", [neighbourOwner]);
  const neighbour = (await createWorkspace(db, neighbourOwner, "Synthetic neighbour church", "church")).tenantId;
  await saveMinistryProfile(db, neighbourOwner, neighbour, { version: 0, published: true, fields: { name: { value: "Synthetic neighbour church", visibility: "public" } }, locations: [] });
  // An external blog connection and destination on the synthetic provider, and an article to send to it.
  installTestKeys();
  const blogConnection = randomUUID();
  const envelope = sealCredential({ secret: SOCIAL_TEST_CREDENTIAL }, credentialBinding(people.tenant, blogConnection));
  await withTenant(db, people.owner, people.tenant, "social:connect", (tx) => tx.insert(socialConnections).values({
    id: blogConnection, tenantId: people.tenant, externalAccountRef: "matrix-blog", platform: "wordpress", displayName: "Synthetic blog", provider: "fake",
    credentialEnvelope: { ...envelope }, createdBy: people.owner,
  }));
  const { rows: [destination] } = await admin.query(`INSERT INTO blog_external_destinations (tenant_id, connection_id, blog_ref, title, platform, health, "authorization")
    VALUES ($1, $2, 'matrix', 'Synthetic blog', 'wordpress', 'healthy', 'authorized') RETURNING id`, [people.tenant, blogConnection]);
  const article = await createBlogPost(db, people.owner, people.tenant);
  // One item of each kind for Publish's list.
  await saveDraft(db, people.owner, people.tenant, { type: "post", content: "Synthetic matrix draft", connectionIds: [] }, socialRouteDeps());
  await writeCampaign(db, people.owner, people.tenant, { name: "Synthetic matrix email", subject: "Synthetic", selection: { listIds: [] }, content: templateDocument("welcome", { ...defaultBrand, address: "1 Synthetic Street" }) });
  return { tenant: people.tenant, photo, banner, gallery, course: course.id, community: community.id, neighbour, neighbourOwner,
    blogConnection, destination: String(destination.id), article: article.id };
}
type Records = Awaited<ReturnType<typeof seedWorkspaceRecords>>;
const ids = () => ({
  campaignId: randomUUID(), linkId: randomUUID(), draftId: randomUUID(), fileId: randomUUID(), itemId: randomUUID(), communityId: randomUUID(),
  docId: randomUUID(), pageId: randomUUID(), caseId: randomUUID(), fundraisingId: randomUUID(), invitationId: randomUUID(), connectionId: randomUUID(),
  postId: randomUUID(), eventId: randomUUID(), automationId: randomUUID(), runId: randomUUID(), bookmarkId: randomUUID(), messageId: randomUUID(),
  noticeId: randomUUID(), itemIdReply: randomUUID(), replyId: randomUUID(), scheduleId: randomUUID(), receiptId: randomUUID(), type: "course", id: randomUUID(),
  kind: "qr", code: "ABCDEFGH", field: "logo",
});
type Access = Partial<MatrixCase<Records>>;
function row(path: string, method: MatrixCase<Records>["method"], access: Access, status: number, body?: unknown,
  tables: readonly [PgTable, ...PgTable[]] = [auditLogs], query?: URLSearchParams): MatrixCase<Records> {
  const prepare = () => ({ params: ids(), body: method === "GET" ? undefined : body ?? {}, query });
  const full = path.startsWith("/api/") ? path : `/api/workspaces/[tenantId]${path}`;
  return { path: full, method, staff: [], denied: 404, ...access, status, prepare, tables } as MatrixCase<Records>;
}
const p = (permission: Permission, denied: 403 | 404) => permit(permission, denied);
const off = (path: string, method: MatrixCase<Records>["method"]) => ({ ...row(path, method, { staff: [], denied: 404 }, 404), signedOut: 404 }) as MatrixCase<Records>;
const cover = { ...coverIntent, kind: "cover" as const };
async function bioVersion({ admin }: MatrixFixture) {
  return Number((await admin.query("SELECT version FROM bio_pages LIMIT 1")).rows[0].version);
}
/** Link in bio pictures: the database answers anyone without Website access with the neutral 404. */
const bio = { ...p("bio:manage", 404) };
const community = (body?: unknown) => (_: MatrixFixture, records: Records) => ({ params: { communityId: records.community }, body });
/** A link between this ministry and the neighbour church: this ministry is the parent (asking) or the child (asked), pending or accepted. */
function churchLink(side: "parent" | "child", accepted: boolean, body?: unknown) {
  return async ({ admin, db, people }: MatrixFixture, records: Records) => {
    await admin.query("DELETE FROM church_network_links WHERE parent_id = ANY($1) OR child_id = ANY($1)", [[people.tenant, records.neighbour]]);
    const [asker, parent, child, acceptor] = side === "parent"
      ? [people.owner, people.tenant, records.neighbour, records.neighbourOwner] : [records.neighbourOwner, records.neighbour, people.tenant, people.owner];
    const link = await requestChurchLink(db, asker, parent, { childId: child }) as { id: string };
    if (accepted) await admin.query("UPDATE church_network_links SET accepted_at = now(), accepted_by = $2 WHERE id = $1", [link.id, acceptor]);
    return { params: { linkId: link.id }, body };
  };
}
function bookmark(body?: unknown) {
  return async ({ db, people }: MatrixFixture, _: Records, actor: Actor) => {
    const browse = p("office:browser", 404);
    const permitted = actor.user && ((browse.staff as readonly string[]).includes(actor.label) || (actor.area === browse.grants?.[0] && (browse.grants?.slice(1) as readonly string[]).includes(actor.level ?? "")));
    const row = await addBookmark(db, permitted ? actor.user! : people.owner, people.tenant, { url: `https://example.invalid/${randomUUID()}` });
    return { params: { bookmarkId: row.id }, body };
  };
}
const seedService = async ({ db, people }: MatrixFixture) =>
  (await createService(db, people.owner, people.tenant, { title: "Synthetic matrix service", startsAt: "2027-01-03T09:00:00.000Z", from: null })).id;
/** A fresh service for each caller, owned by the ministry's owner. */
function service(body?: unknown) {
  return async (fixture: MatrixFixture) => ({ params: { serviceId: await seedService(fixture) }, body });
}
function bioRow(path: string, method: MatrixCase<Records>["method"], status: number,
  prepare: (fixture: MatrixFixture, records: Records, actor: Actor) => Promise<{ params?: Record<string, string>; body?: unknown }>): MatrixCase<Records> {
  return { ...row(path, method, bio, status, undefined, [bioPages, bioFiles]), prepare } as MatrixCase<Records>;
}
/** A pending upload by the caller when they may upload, otherwise by the owner: only the uploader confirms it. */
const upload = (kind: BioImageKind) => async ({ db, people }: MatrixFixture, _: Records, actor: Actor) => {
  const permitted = actor.user && ["owner", "admin"].includes(actor.label) || (actor.area === "website" && actor.level === "manage");
  const { file } = await createBioPhotoUpload(db, permitted ? actor.user! : people.owner, people.tenant, cover, bioStorage, kind);
  return { params: { fileId: file.id } };
};
const version = { fileId: null, version: 1 };

/**
 * Publish's list answers every signed-in caller and holds only what they may read: nothing for a caller with no publishing right, a non-member or
 * another ministry's owner; one kind for someone granted only that kind.
 */
const contentPermission: Record<ContentSource, Permission> = { post: "social:schedule", email: "newsletter:campaigns", article: "blog:manage" };
function contentList(scenario: string, permission: Permission): MatrixCase<Records> {
  const verify = (response: string, _: Records, actor: Actor) => {
    const page = JSON.parse(response) as ContentPage;
    const may = (source: ContentSource) => actor.area ? can(roleToken("collaborator", { [actor.area]: actor.level as AccessLevel }), contentPermission[source])
      : ["owner", "admin", "member", "viewer"].includes(actor.label) && can(actor.label as "owner", contentPermission[source]);
    const expected = contentSources.filter(may);
    expect([...page.readable].sort(), actor.label).toEqual([...expected].sort());
    expect([...new Set(page.items.map((item) => item.source))].sort(), actor.label).toEqual([...expected].sort());
  };
  const levels = permit(permission, 404).grants!.slice(1) as AccessLevel[];
  return { path: "/api/workspaces/[tenantId]/content", method: "GET", scenario, staff: [], allSignedIn: true, grants: [permissionArea[permission] as "social", ...levels], denied: 404, status: 200, verify };
}

export const workspaceRecordCases: MatrixCase<Records>[] = [
  // Closing and keeping the ministry, and putting an event back (U10-10): the owner alone, grants give nothing. The owner types a wrong name, keeps
  // a ministry that is open and asks for an event that is not there, so nothing changes for the other rows.
  { path: "/api/workspaces/[tenantId]/closing", method: "GET", staff: ["owner"], denied: 403,
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ events: [] }) },
  { path: "/api/workspaces/[tenantId]/closing", method: "POST", staff: ["owner"], denied: 403, status: 400, tables: [ministryClosings],
    prepare: () => ({ body: { name: "Not the ministry’s name" } }) },
  { path: "/api/workspaces/[tenantId]/closing", method: "DELETE", staff: ["owner"], denied: 403, tables: [ministryClosings] },
  { path: "/api/workspaces/[tenantId]/closing/events/[eventId]", method: "POST", staff: ["owner"], denied: 403, status: 404, tables: [events],
    prepare: () => ({ params: { eventId: randomUUID() } }) },
  // Publish
  contentList("social grant only", "social:schedule"),
  contentList("newsletter grant only", "newsletter:campaigns"),
  contentList("blog grant only", "blog:manage"),
  // The ministers directory, as a ministry reads it (U06). Which profiles each ministry sees is in minister-directory.test.ts.
  { path: "/api/workspaces/[tenantId]/ministers", method: "GET", ...p("contacts:read", 403),
    verify: (text) => expect(JSON.parse(text)).toHaveProperty("items") },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]", method: "GET", ...p("contacts:read", 403),
    prepare: async (fixture) => ({ params: await seedMinister(fixture) }),
    verify: (text) => expect(JSON.parse(text)).toMatchObject({ displayName: "Synthetic listed minister" }) },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/photo", method: "GET", ...p("contacts:read", 403),
    prepare: async (fixture) => ({ params: await seedMinister(fixture) }),
    verify: (text) => expect(text).toBe("synthetic") },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/report", method: "POST", ...p("contacts:read", 403), tables: [ministerProfiles],
    prepare: async (fixture) => ({ params: await seedMinister(fixture), body: { reason: "other" } }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ reported: true }) },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/shortlist", method: "PUT", ...p("contacts:write", 403), tables: [ministerShortlists],
    prepare: async (fixture) => ({ params: await seedMinister(fixture), body: { shortlisted: true } }),
    verify: (text) => expect(JSON.parse(text)).toEqual({ shortlisted: true }) },
  // Invitations and contact requests (0287): the matrix ministry is not a verified church, so an allowed role is told there is nothing.
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/invitation", method: "GET", ...p("contacts:read", 403), status: 404,
    prepare: async (fixture) => ({ params: await seedMinister(fixture) }) },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/invitation", method: "POST", ...p("contacts:read", 403), status: 404, tables: [inquiries],
    prepare: async (fixture) => ({ params: await seedMinister(fixture), body: { message: "Come and serve" } }) },
  { path: "/api/workspaces/[tenantId]/ministers/[ministerId]/invitation", method: "DELETE", ...p("contacts:read", 403), status: 404, tables: [inquiries],
    prepare: async (fixture) => ({ params: await seedMinister(fixture) }) },
  { path: "/api/workspaces/[tenantId]/inquiries", method: "GET", ...p("contacts:read", 403), status: 404 },
  { path: "/api/workspaces/[tenantId]/inquiries/[inquiryId]", method: "POST", ...p("contacts:read", 403), status: 404, tables: [inquiries, inquiryBlocks],
    prepare: () => ({ params: { inquiryId: "00000000-0000-4000-8000-000000000001" }, body: { action: "accept" } }) },
  // Account
  row("/api/account/delete", "POST", { allSignedIn: true }, 400, { confirm: "wrong" }),
  off("/api/account/donation-receipts", "GET"),
  off("/api/account/donation-receipts/[receiptId]/manage", "POST"),
  off("/api/church-referrals", "POST"),
  // Blog
  // Outside production a sign-in starts against the synthetic provider. Like the refresh below: owners and admins only.
  row("/blog/destinations", "POST", { staff: managers, denied: 404 }, 200, { action: "start", platform: "wordpress" }),
  // Refreshing a connected blog follows the social connection policy: the ministry's owners and admins.
  { ...row("/blog/destinations/[connectionId]", "POST", { staff: managers, denied: 404 }, 200, undefined, [blogExternalDestinations]),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { connectionId: records.blogConnection }, body: {} }) } as MatrixCase<Records>,
  // Whether the article names its writer: read by the blog's managers; saying no is open to them too (saying yes is the writer's own, tested with the page).
  ...(["GET", "PUT"] as const).map((method) => ({ ...row("/blog/posts/[postId]/author", method, p("blog:manage", 404), 200, method === "PUT" ? { shown: false } : undefined),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { postId: records.article } }) }) as MatrixCase<Records>),
  // Photos from the trip team, as staff choose them: the blog's managers; everyone else receives the neutral 404.
  ...(["GET", "PUT"] as const).map((method) => ({ ...row("/blog/posts/[postId]/team-photos", method, p("blog:manage", 404), 200),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { postId: records.article }, body: method === "PUT" ? { chosen: [], rev: "4f53cda18c2baa0c0354bb5f9a3ecbe5" } : undefined }) }) as MatrixCase<Records>),
  // A photo that is not this report's trip's: managers reach the lookup and find nothing.
  ...(["GET", "DELETE"] as const).map((method) => ({ ...row("/blog/posts/[postId]/team-photos/[photoId]", method, p("blog:manage", 404), 404),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { postId: records.article, photoId: "00000000-0000-4000-8000-000000000000" } }) }) as MatrixCase<Records>),
  // A mission report's album: the blog's managers read and keep it; everyone else receives the neutral 404.
  ...(["GET", "PUT"] as const).map((method) => ({ ...row("/blog/posts/[postId]/album", method, p("blog:manage", 404), 200),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { postId: records.article }, /* `rev` names the empty list. */ body: method === "PUT" ? { photos: [], rev: "4f53cda18c2baa0c0354bb5f9a3ecbe5" } : undefined }) }) as MatrixCase<Records>),
  // A stale article version: a Website manager reaches the version check (409) and everyone else receives the neutral 404.
  { ...row("/blog/posts/[postId]/destinations", "POST", p("blog:manage", 404), 409, undefined, [blogExternalDeliveries, blogExternalJobs]),
    prepare: async ({ admin }: MatrixFixture, records: Records) => {
      // A refresh against the synthetic provider may mark the destination unavailable; restore it first.
      await admin.query("UPDATE blog_external_destinations SET health = 'healthy', \"authorization\" = 'authorized' WHERE id = $1", [records.destination]);
      return { params: { postId: records.article }, body: { version: 999, destinationId: records.destination, operation: "check" } };
    } } as MatrixCase<Records>,
  // Campaign Connect
  // Synthetic intake forms are switched off here: every signed-in caller receives 404.
  row("/campaigns/[campaignId]/connect/forms", "POST", { staff: [], denied: 404 }, 404, {}),
  row("/campaigns/[campaignId]/connect/links/[linkId]/actions", "POST", p("connect:publish", 403), 404, { action: "publish" }),
  row("/campaigns/[campaignId]/connect/links/[linkId]/export", "GET", p("campaigns:write", 403), 404, undefined, [auditLogs], new URLSearchParams({ format: "png" })),
  // Landing pages are edited by owners, admins and members; collaborators receive the route's 403.
  row("/campaigns/[campaignId]/connect/links/[linkId]/landing", "PUT", { staff: writers, denied: 403 }, 404, { expectedRevision: 0, expectedCode: "a".repeat(32), definition: { heading: "", message: "", cards: [] } }),
  row("/campaigns/[campaignId]/connect/links/[linkId]/landing/publish", "POST", p("connect:publish", 403), 404, { expectedRevision: 0, expectedCode: "a".repeat(32) }),
  off("/campaigns/[campaignId]/connect/responses/assisted/[kind]/[code]", "POST"),
  row("/campaigns/[campaignId]/events", "PUT", p("campaigns:write", 403), 404, { eventId: randomUUID(), linked: true }),
  row("/campaigns/drafts/[draftId]/cover", "PUT", p("campaigns:write", 403), 404, version),
  row("/campaigns/drafts/[draftId]/cover/uploads", "POST", p("campaigns:write", 403), 404, cover),
  // Church directory and network
  row("/church-directory", "GET", { staff: ["owner", "admin"], denied: 404 }, 200),
  row("/church-directory", "PUT", { staff: ["owner"], denied: 404 }, 200, { optedIn: false }),
  row("/church-directory", "POST", { staff: ["owner"], denied: 404 }, 200),
  row("/church-network", "GET", { staff: ["owner"], denied: 404 }, 200),
  { ...row("/church-network", "POST", { staff: ["owner"], denied: 404 }, 200, undefined, [churchNetworkLinks]),
    prepare: async ({ admin, people }: MatrixFixture, records: Records) => {
      await admin.query("DELETE FROM church_network_links WHERE parent_id = $1", [people.tenant]);
      return { body: { childId: records.neighbour } };
    } } as MatrixCase<Records>,
  // A link another church asked for: this ministry's owner accepts, reads or ends it.
  { ...row("/church-network/[linkId]", "GET", { staff: ["owner"], denied: 404 }, 200), prepare: churchLink("parent", true) } as MatrixCase<Records>,
  { ...row("/church-network/[linkId]", "PATCH", { staff: ["owner"], denied: 404 }, 200, undefined, [churchNetworkLinks]), prepare: churchLink("child", false, { accept: true }) } as MatrixCase<Records>,
  { ...row("/church-network/[linkId]", "DELETE", { staff: ["owner"], denied: 404 }, 200, undefined, [churchNetworkLinks]), prepare: churchLink("child", true) } as MatrixCase<Records>,
  // Community shelves, pictures, points and review
  row("/catalog/[itemId]/next", "PUT", p("catalog:manage", 403), 404, { nextId: null }),
  { ...row("/communities/[communityId]/catalog/[itemId]", "PUT", p("catalog:manage", 404), 200, undefined, [communityProductLinks]),
    prepare: (_: MatrixFixture, records: Records) => ({ params: { communityId: records.community, itemId: records.course }, body: { position: 0 } }) } as MatrixCase<Records>,
  { ...row("/communities/[communityId]/catalog/[itemId]", "DELETE", p("catalog:manage", 404), 200, undefined, [communityProductLinks]),
    prepare: async ({ db, people }: MatrixFixture, records: Records) => {
      await setCommunityProductLink(db, people.owner, people.tenant, records.community, records.course, { position: 0 });
      return { params: { communityId: records.community, itemId: records.course } };
    } } as MatrixCase<Records>,
  row("/communities/[communityId]/picture/cover", "PUT", p("communities:manage", 403), 404, version),
  row("/communities/[communityId]/cover-image/cover", "PUT", p("communities:manage", 403), 404, version),
  row("/communities/[communityId]/picture/cover/uploads", "POST", p("communities:manage", 403), 404, cover),
  row("/communities/[communityId]/cover-image/cover/uploads", "POST", p("communities:manage", 403), 404, cover),
  // Points answer only the community's own members and hosts: here its owner, whatever other ministry role a caller holds.
  { ...row("/communities/[communityId]/points", "GET", { staff: ["owner"], denied: 404 }, 200), prepare: community() } as MatrixCase<Records>,
  { ...row("/communities/[communityId]/points", "POST", { staff: ["owner"], denied: 404 }, 200, undefined, [communityPointsHiddenMembers]),
    prepare: async (fixture: MatrixFixture, records: Records) => community({ action: "set_my_leaderboard_visibility", input: { hidden: false } })(fixture, records) } as MatrixCase<Records>,
  { ...row("/communities/[communityId]/review-request", "POST", p("communities:manage", 404), 404, undefined, [communityTakedownAppeals]),
    prepare: community({ message: "Synthetic review request" }) } as MatrixCase<Records>,
  row("/communities/email-suppressions", "DELETE", { staff: ["owner", "admin"], grants: ["communities"], denied: 403 }, 200, undefined, [auditLogs], new URLSearchParams({ id: randomUUID() })),
  // Discover
  // Discover listing changes belong to the ministry's owners and admins.
  { ...row("/discover/listings/[type]/[id]", "PATCH", { staff: managers, denied: 404 }, 200, undefined, [discoverControls, discoverListings]),
    prepare: async ({ admin }: MatrixFixture, records: Records) => {
      const { rows } = await admin.query("SELECT version FROM discover_controls WHERE resource_id = $1", [records.course]);
      return { params: { type: "course", id: records.course }, body: { version: Number(rows[0]?.version ?? 0), optIn: false } };
    } } as MatrixCase<Records>,
  row("/api/discover/reports", "POST", { allSignedIn: true }, 404, { type: "course", id: randomUUID(), reason: "spam" }),
  row("/api/discover/saves", "POST", { allSignedIn: true }, 200, { type: "course", id: randomUUID() }),
  row("/api/discover/saves", "DELETE", { allSignedIn: true }, 200, { type: "course", id: randomUUID() }),
  // Docs
  row("/docs/[docId]/apply-template", "POST", p("docs:read", 403), 404, { template: "meeting-notes", mode: "new_pages" }),
  row("/docs/[docId]/attachments", "POST", p("docs:read", 403), 404, { fileId: randomUUID() }),
  row("/docs/[docId]/blog-copy", "POST", p("docs:read", 403), 404, { pageId: randomUUID() }),
  row("/docs/[docId]/import", "POST", p("docs:read", 403), 404, { format: "markdown", text: "# Synthetic import" }),
  row("/docs/[docId]/pages/[pageId]/shares", "POST", p("docs:read", 403), 404, { userId: "matrix-nobody", role: "view" }),
  row("/docs/[docId]/public-link", "POST", p("docs:read", 403), 404, { enabled: false }),
  row("/docs/drive-import", "GET", p("docs:manage", 404), 404),
  row("/docs/import", "POST", p("docs:write", 403), 200, { format: "markdown", text: "# Synthetic import" }),
  // Events check-in
  off("/events/[eventId]/check-ins", "GET"),
  off("/events/[eventId]/check-ins", "POST"),
  off("/events/[eventId]/pass", "GET"),
  // Files
  // Uploads are for owners, admins and members; every collaborator and viewer receives the route's 403.
  row("/files", "POST", { staff: writers, denied: 403 }, 201, { name: "matrix.png", mime: "image/png", size: 12, checksum: "a".repeat(64) }),
  row("/files/[fileId]", "GET", p("workspace:read", 403), 404),
  row("/files/[fileId]", "DELETE", p("workspace:read", 403), 404),
  row("/files/[fileId]/confirm", "POST", { staff: writers, denied: 403 }, 404),
  row("/files/[fileId]/download", "GET", p("workspace:read", 403), 404),
  row("/files/[fileId]/picture", "GET", p("workspace:read", 403), 404),
  // Follow-up
  row("/followup-cases", "POST", p("followup:manage", 403), 200, {}),
  row("/followup-cases/[caseId]", "PATCH", p("followup:manage", 403), 404, { assigneeId: null, version: 1 }),
  row("/followup-cases/[caseId]/offers", "POST", p("followup:manage", 403), 404, { kind: "community", targetId: "00000000-0000-4000-8000-000000000001" }),
  // Fundraising and giving
  row("/fundraising/[fundraisingId]/page/cover", "PUT", p("fundraising:publish", 403), 404, version),
  row("/fundraising/[fundraisingId]/page/cover/uploads", "POST", p("fundraising:publish", 403), 404, cover),
  row("/giving/statements/review", "POST", p("giving:record", 403), 200, { action: "ignore", ids: [randomUUID()] }),
  // Invitations
  { ...row("/invitations/[invitationId]", "POST", p("members:write", 404), 200, undefined, [workspaceInvitations]),
    prepare: async ({ db, people }: MatrixFixture) => {
      const invitation = await inviteMember(db, people.owner, people.tenant, { email: `matrix-${randomUUID()}@example.invalid`, role: "member" }) as unknown as { id: string };
      return { params: { invitationId: invitation.id }, body: { action: "reissue_link" } };
    } } as MatrixCase<Records>,
  // Link in bio
  { ...row("/link-in-bio", "PUT", p("bio:manage", 403), 200, undefined, [bioPages]),
    prepare: async ({ db, people }: MatrixFixture) => {
      const page = await getBioPage(db, people.owner, people.tenant);
      return { body: { version: page.version, definition: page.draft } };
    } } as MatrixCase<Records>,
  bioRow("/link-in-bio/photo/cover", "GET", 200, async () => ({})),
  // With no picture the permitted answer is "not found": the bytes of one come from storage, which this matrix does not call (page-builder browser spec).
  bioRow("/link-in-bio/photo/picture", "GET", 404, async (fixture) => { await fixture.admin.query("update bio_pages set photo_file_id = null"); return {}; }),
  bioRow("/link-in-bio/photo/cover", "PUT", 200, async (fixture, records) => ({ body: { fileId: records.photo, version: await bioVersion(fixture) } })),
  bioRow("/link-in-bio/photo/cover/uploads", "POST", 200, async () => ({ body: cover })),
  bioRow("/link-in-bio/photo/cover/uploads/[fileId]/confirm", "POST", 200, upload("photo")),
  bioRow("/link-in-bio/banner/cover", "GET", 200, async () => ({})),
  // With no picture the permitted answer is "not found": the bytes of one come from storage, which this matrix does not call (page-builder browser spec).
  bioRow("/link-in-bio/banner/picture", "GET", 404, async (fixture) => { await fixture.admin.query("update bio_pages set cover_file_id = null"); return {}; }),
  bioRow("/link-in-bio/banner/cover", "PUT", 200, async (fixture, records) => ({ body: { fileId: records.banner, version: await bioVersion(fixture) } })),
  bioRow("/link-in-bio/banner/cover/uploads", "POST", 200, async () => ({ body: cover })),
  bioRow("/link-in-bio/banner/cover/uploads/[fileId]/confirm", "POST", 200, upload("cover")),
  bioRow("/link-in-bio/gallery/[fileId]/cover", "GET", 200, async (_, records) => ({ params: { fileId: records.gallery } })),
  bioRow("/link-in-bio/gallery/cover/uploads", "POST", 200, async () => ({ body: cover })),
  bioRow("/link-in-bio/gallery/cover/uploads/[fileId]/confirm", "POST", 200, upload("gallery")),
  row("/link-in-bio/messages/[messageId]", "PATCH", p("bio:manage", 403), 404, { status: "handled" }),
  // Check the published profile before unpublishing the bio also hides the profile.
  // A logo shown to members reaches owners, admins and members as a short-lived redirect; everyone else receives the neutral 404.
  { ...row("/profile/images/[field]", "GET", { staff: writers, denied: 404 }, 302), prepare: () => ({ params: { field: "logo" } }) } as MatrixCase<Records>,
  { ...row("/link-in-bio/publication", "POST", p("bio:manage", 403), 200, undefined, [bioPages]),
    prepare: async (fixture: MatrixFixture) => ({ body: { action: "unpublish", version: await bioVersion(fixture) } }) } as MatrixCase<Records>,
  row("/link-in-bio/visibility", "PUT", p("bio:manage", 403), 200, { visibility: "unlisted" }, [bioPages]),
  // Newsletter
  row("/newsletter/images", "POST", p("newsletter:campaigns", 404), 200, { name: "matrix.png", mime: "image/png", size: 12, checksum: "a".repeat(64) }),
  row("/newsletter/images/suggest", "POST", p("newsletter:campaigns", 404), 400, { videoUrl: "https://video.example.invalid/x" }),
  // Office
  row("/office/bookmarks", "POST", p("office:browser", 404), 200, { url: "https://example.invalid/matrix" }),
  // Bookmarks are personal: the caller's own when they may browse, otherwise the owner's.
  { ...row("/office/bookmarks/[bookmarkId]", "PATCH", p("office:browser", 404), 200, undefined, [officeBookmarks]), prepare: bookmark({ title: "Synthetic" }) } as MatrixCase<Records>,
  { ...row("/office/bookmarks/[bookmarkId]", "DELETE", p("office:browser", 404), 200, undefined, [officeBookmarks]), prepare: bookmark() } as MatrixCase<Records>,
  // Profile images
  // Rights requests
  row("/rights-requests", "PATCH", p("connect:privacy", 403), 404, { id: randomUUID(), version: 1, verification: "pending", outcome: null }),
  // Volunteers
  // Founder decision 22 Dec 2026: the roster and serving invitations are for the people who assign others (volunteers:manage).
  row("/volunteers/invitations", "GET", p("volunteers:manage", 404), 200, undefined, [auditLogs], new URLSearchParams({ roleId: "00000000-0000-4000-8000-000000000001" })),
  row("/volunteers/invitations", "POST", p("volunteers:manage", 404), 400),
  row("/volunteers/invitations", "PUT", p("volunteers:manage", 404), 400),
  row("/volunteers", "GET", p("volunteers:manage", 404), 200, undefined, [auditLogs], new URLSearchParams({ from: "2026-12-01", to: "2026-12-31" })),
  row("/volunteers", "POST", p("volunteers:participate", 404), 200, { action: "availability", date: "2026-12-20", unavailable: true }),
  // Service planning (U03-15): owners and admins.
  row("/services", "GET", p("members:write", 403), 200),
  row("/services", "POST", p("members:write", 403), 200, { title: "Synthetic matrix service", startsAt: "2027-01-03T09:00:00.000Z", from: null }),
  { ...row("/services/[serviceId]", "GET", p("members:write", 403), 200), prepare: service() } as MatrixCase<Records>,
  { ...row("/services/[serviceId]", "PUT", p("members:write", 403), 409), prepare: service({ title: "Synthetic", startsAt: "2027-01-03T09:00:00.000Z", arriveMinutes: 45, version: 999, parts: [] }) } as MatrixCase<Records>,
  { ...row("/services/[serviceId]/event", "GET", p("members:write", 403), 200), prepare: service() } as MatrixCase<Records>,
  { ...row("/services/[serviceId]/event", "PUT", p("members:write", 403), 200), prepare: service({ eventId: null }) } as MatrixCase<Records>,
  { ...row("/services/[serviceId]/share", "POST", p("members:write", 403), 409), prepare: service({ version: 999 }) } as MatrixCase<Records>,
  { ...row("/services/[serviceId]", "DELETE", p("members:write", 403), 200), prepare: service() } as MatrixCase<Records>,
  { ...row("/service-orders", "POST", p("members:write", 403), 200), prepare: async (fixture: MatrixFixture) => ({ body: { name: "Synthetic order", serviceId: await seedService(fixture) } }) } as MatrixCase<Records>,
  { ...row("/service-orders/[orderId]", "DELETE", p("members:write", 403), 200), prepare: async (fixture: MatrixFixture) => ({ params: {
    orderId: (await saveServiceOrder(fixture.db, fixture.people.owner, fixture.people.tenant, { name: "Synthetic order", serviceId: await seedService(fixture) })).id } }) } as MatrixCase<Records>,
];
