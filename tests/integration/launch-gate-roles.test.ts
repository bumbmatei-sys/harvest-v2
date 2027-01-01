import { email, origin, setupRoleMatrix, type Actor } from "../helpers/role-matrix/fixture";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { beforeAll, expect, it, vi } from "vitest";
import * as profile from "@/app/api/profile/route";
import * as campaign from "@/app/api/workspaces/[tenantId]/campaigns/route";
import * as campaignDetail from "@/app/api/workspaces/[tenantId]/campaigns/[campaignId]/route";
import * as catalog from "@/app/api/workspaces/[tenantId]/catalog/route";
import * as community from "@/app/api/workspaces/[tenantId]/communities/route";
import * as contacts from "@/app/api/workspaces/[tenantId]/contacts/route";
import * as contact from "@/app/api/workspaces/[tenantId]/contacts/[contactId]/route";
import * as giving from "@/app/api/workspaces/[tenantId]/giving/ledger/route";
import * as donor from "@/app/api/workspaces/[tenantId]/giving/donors/[contactId]/history/route";
import * as members from "@/app/api/workspaces/[tenantId]/members/route";
import * as rights from "@/app/api/workspaces/[tenantId]/rights-requests/route";
import * as social from "@/app/api/workspaces/[tenantId]/social/drafts/route";
import type { PgTable } from "drizzle-orm/pg-core";
import { campaigns, catalogItems, communities, contacts as contactTable, crmRightsRequests, socialDrafts,
  userProfiles, users, workspaceMemberAccess, workspaceMembers } from "@/db/schema";
import { snapshot } from "../helpers/role-matrix/run";
import { accountCases } from "../helpers/role-matrix/account";
import { catalogCases } from "../helpers/role-matrix/catalog";
import { blogCases } from "../helpers/role-matrix/blog";
import { communityCases } from "../helpers/role-matrix/communities";
import { campaignCases } from "../helpers/role-matrix/campaigns";
import { eventCases } from "../helpers/role-matrix/events";
import { givingCases } from "../helpers/role-matrix/giving";
import { docCases } from "../helpers/role-matrix/docs";
import { crmCases } from "../helpers/role-matrix/crm";
import { matrixKey } from "../helpers/role-matrix/cases";
import { newsletterCases } from "../helpers/role-matrix/newsletter";
import { socialCases } from "../helpers/role-matrix/social";
import { workspaceCases } from "../helpers/role-matrix/workspace";
import { crmWorkCases } from "../helpers/role-matrix/crm-work";
import { socialOpsCases } from "../helpers/role-matrix/social-ops";
import { newsletterOpsCases } from "../helpers/role-matrix/newsletter-ops";
import { workspaceMiscCases } from "../helpers/role-matrix/workspace-misc";
import { communityLiveCases } from "../helpers/role-matrix/community-live";
import { communityMemberCases } from "../helpers/role-matrix/community-member";
import { workspaceRecordCases } from "../helpers/role-matrix/workspace-records";
import type { AccessArea, AccessLevel } from "@/lib/access-areas";
import { proxy } from "@/proxy";
import { createCampaign } from "@/server/campaigns";
import { createCommunity } from "@/server/communities";
import { createContact } from "@/server/contacts";
import { createRightsRequest } from "@/server/crm-rights-requests";
import { createCatalogItem } from "@/server/free-catalog";
import { recordGeneralGift } from "@/server/fundraising";
import { saveDraft } from "@/server/social/drafts";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { putMember } from "@/server/workspaces";
import { launchApiInventory } from "../helpers/launch-api-inventory";

const workspace = "/api/workspaces/[tenantId]";
const ownMarker = "Synthetic matrix record";
const foreignMarker = "Synthetic other ministry record";
const memberTarget = "matrix-editable";
const inventory = launchApiInventory();
const contract = readFileSync("docs/acceptance/launch-gate-roles.md", "utf8");
const idempotencyKey = () => randomUUID();

let records: { own: FixtureRecords; foreign: FixtureRecords };
type FixtureRecords = { contactId: string; campaignId: string; rightsId: string };
let fixture: Awaited<ReturnType<typeof setupRoleMatrix>>;

beforeAll(async () => {
  fixture = await setupRoleMatrix();
  const { db, people } = fixture;
  await db.insert(users).values({ id: memberTarget, name: memberTarget, email: email(memberTarget) });
  await putMember(db, people.owner, people.tenant, email(memberTarget), "viewer");
  const seed = async (tenant: string, user: string, marker: string, slug: string) => {
    const { id: contactId } = await createContact(db, user, tenant, { name: marker });
    const { id: campaignId } = await createCampaign(db, user, tenant, { name: marker, type: "conference" }, idempotencyKey());
    const { id: rightsId } = await createRightsRequest(db, user, tenant, { kind: "access", contactId });
    await createCommunity(db, user, tenant, { name: marker, slug });
    await createCatalogItem(db, user, tenant, { title: marker, slug, kind: "course", visibility: "listed" });
    await recordGeneralGift(db, user, tenant, { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01",
      contactId, fundName: marker, methodLabel: "Bank transfer" }, idempotencyKey());
    await saveDraft(db, user, tenant, { type: "post", content: marker, connectionIds: [] }, socialRouteDeps());
    return { contactId, campaignId, rightsId };
  };
  records = {
    own: await seed(people.tenant, people.owner, ownMarker, "matrix-own"),
    foreign: await seed(people.other, people.outsider, foreignMarker, "matrix-other"),
  };
}, 120_000);

type MatrixRow = {
  route: string; method: string; personal?: boolean;
  handle: (request: Request, context: { params: Promise<{ tenantId: string; contactId: string; campaignId: string }> }) => Promise<Response>;
  staff: string[]; grant?: [AccessArea, ...AccessLevel[]]; ok: number; denied: 403 | 404;
  body?: () => unknown; tables?: PgTable[]; containsFixture?: boolean; containsRightsRequest?: boolean;
};
const staff = ["owner", "admin"], writers = [...staff, "member"], readers = [...writers, "viewer"];
const matrix: MatrixRow[] = [
  { route: "/contacts", method: "GET", handle: contacts.GET, staff: writers, grant: ["crm", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/contacts", method: "POST", tables: [contactTable], handle: contacts.POST, staff: writers, grant: ["crm", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new contact" }) },
  { route: "/contacts/[contactId]", method: "GET", handle: contact.GET, staff: writers, grant: ["crm", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/campaigns", method: "GET", handle: campaign.GET, staff: readers, grant: ["campaigns", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/campaigns", method: "POST", tables: [campaigns], handle: campaign.POST, staff: writers, grant: ["campaigns", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new campaign", type: "conference" }) },
  { route: "/campaigns/[campaignId]", method: "GET", handle: campaignDetail.GET, staff: readers,
    grant: ["campaigns", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/communities", method: "GET", handle: community.GET, staff: readers, grant: ["communities", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/communities", method: "POST", tables: [communities], handle: community.POST, staff, grant: ["communities", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new community", slug: `matrix-${randomUUID()}` }) },
  { route: "/catalog", method: "GET", handle: catalog.GET, staff: readers, grant: ["catalog", "view", "manage"], ok: 200, denied: 404 },
  { route: "/catalog", method: "POST", tables: [catalogItems], handle: catalog.POST, staff, grant: ["catalog", "manage"], ok: 200, denied: 404,
    body: () => ({ title: "Synthetic matrix new course", kind: "course", slug: `matrix-${randomUUID()}` }) },
  { route: "/giving/ledger", method: "GET", handle: giving.GET, staff, ok: 200, denied: 403, containsFixture: true },
  { route: "/giving/donors/[contactId]/history", method: "GET", handle: donor.GET, staff, ok: 200, denied: 403 },
  { route: "/members", method: "PUT", tables: [workspaceMembers, workspaceMemberAccess], handle: members.PUT, staff, ok: 200, denied: 403,
    body: () => ({ email: email(memberTarget), role: "member" }) },
  { route: "/rights-requests", method: "GET", handle: rights.GET, staff, ok: 200, denied: 403, containsRightsRequest: true },
  { route: "/rights-requests", method: "POST", tables: [crmRightsRequests], handle: rights.POST, staff, ok: 201, denied: 403,
    body: () => ({ kind: "correction", contactId: records.own.contactId }) },
  { route: "/social/drafts", method: "GET", handle: social.GET, staff, grant: ["social", "manage"], ok: 200, denied: 404, containsFixture: true },
  { route: "/social/drafts", method: "POST", tables: [socialDrafts], handle: social.POST, staff, grant: ["social", "manage"], ok: 201, denied: 404,
    body: () => ({ type: "post", content: "Synthetic matrix new draft", connectionIds: [] }) },
  { route: "/profile", personal: true, method: "GET", handle: profile.GET, staff: [], ok: 200, denied: 403 },
  { route: "/profile", personal: true, method: "PATCH", tables: [userProfiles], handle: profile.PATCH, staff: [], ok: 200, denied: 403,
    body: () => ({ locale: "en" }) },
];

const fullPath = (row: MatrixRow) => row.personal ? `/api${row.route}` : `${workspace}${row.route}`;

function call(row: MatrixRow, actor: Actor, body = row.body?.(), contactId = records.own.contactId) {
  const { tenant: tenantId } = fixture.people, { campaignId } = records.own;
  const path = fullPath(row).replace("[tenantId]", tenantId).replace("[contactId]", contactId).replace("[campaignId]", campaignId);
  const headers = new Headers({ origin, "content-type": "application/json", "idempotency-key": idempotencyKey() });
  if (actor.cookie) headers.set("cookie", actor.cookie);
  return row.handle(new NextRequest(`${origin}${path}`, {
    method: row.method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve({ tenantId, contactId, campaignId }) });
}

it("matches every API route and explicit method to the checked-in acceptance inventory", async () => {
  const [inventoryDoc, exclusionDoc] = contract.split("\n## Not covered\n");
  const tableRows = (section: string) => [...section.matchAll(/^\| `(\/api[^\s`]*)` \| ([A-Z, ]+) \| (.+) \|$/gm)];
  const documented = tableRows(inventoryDoc);
  expect(documented.map(([, path, http]) => ({ path, http: http.split(", ") }))).toEqual(inventory);

  const keys = (path: string, methods: string) => methods.split(", ").map((method) => matrixKey({ path, method }));
  const declared = inventory.flatMap(({ path, http }) => keys(path, http.join(", ")));
  const proven = documented.flatMap(([, path, , proof]) => proof === "—" || proof === "Pending" ? [] : keys(path, proof));
  const excluded = tableRows(exclusionDoc).flatMap(([, path, http]) => keys(path, http));
  const fixedSection = contract.split("\n## Fixed methods\n")[1]?.split("\n## ")[0] ?? "";
  const fixed = [...fixedSection.matchAll(/^\| `([A-Z]+ \/api[^\s`]*)` \| \S.* \|$/gm)].map(([, method]) => method);
  const areaProof = [...accountCases, ...blogCases, ...communityCases, ...campaignCases, ...catalogCases, ...crmCases, ...docCases, ...eventCases, ...givingCases, ...newsletterCases, ...socialCases, ...workspaceCases,
    ...crmWorkCases, ...socialOpsCases, ...newsletterOpsCases, ...workspaceMiscCases, ...communityLiveCases,
    ...communityMemberCases, ...workspaceRecordCases].map(matrixKey);
  const originalProof = matrix.map((row) => matrixKey({ method: row.method, path: fullPath(row) }));
  expect(proven.toSorted()).toEqual([...new Set([...originalProof, ...areaProof])].toSorted());
  expect(new Set(excluded).size).toBe(excluded.length);
  for (const key of excluded) expect(declared).toContain(key);
  for (const key of proven) {
    expect(declared).toContain(key);
    expect(excluded).not.toContain(key);
  }
  expect(new Set(fixed).size).toBe(fixed.length);
  for (const key of fixed) expect(proven).toContain(key);

  expect(contract).toContain(`| Explicit API methods | ${declared.length} |`);
  expect(contract).toContain(`| Role matrix | ${proven.length} |`);
  expect(contract).toContain(`| Not covered by ministry roles | ${excluded.length} |`);
  expect(contract).toContain(`| Pending route fixtures and assertions | ${declared.length - proven.length - excluded.length} |`);
  expect(contract).toContain(`| Route methods fixed | ${fixed.length} |`);
});

it("enforces the configured origin at ingress for every inventoried browser mutation", async () => {
  const delegated = new Set([
    "/api/auth/[...all]", "/api/communities/email-feedback", "/api/communities/unsubscribe", "/api/integrations/ads/webhook/[provider]",
    "/api/integrations/social/webhook/[provider]", "/api/integrations/webhook/[provider]", "/api/newsletter/callback",
    "/api/newsletter/unsubscribe", "/api/payments/stripe/connect-webhook", "/api/qa/sign-in",
    // The virus scanner's answer (U01-13): no browser and no session, a signature over the exact body.
    "/api/files/scan-answer",
  ]);
  const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    for (const { path, http } of inventory) {
      const url = `${origin}${path.replaceAll(/\[[^\]]+\]/g, "fixture")}`;
      for (const method of http.filter((value) => ["POST", "PATCH", "PUT", "DELETE"].includes(value))) {
        const own = await proxy(new NextRequest(url, { method, headers: { origin } }));
        expect(own.headers.get("x-middleware-next"), `${method} ${path}`).toBe("1");
        for (const foreign of [null, "https://foreign.example.test"]) {
          const denied = await proxy(new NextRequest(url, { method, headers: foreign ? { origin: foreign } : {} }));
          expect(denied.status, `${method} ${path}`).toBe(method === "POST" && delegated.has(path) ? 200 : 403);
        }
      }
    }
  } finally { log.mockRestore(); }
});

it.each(matrix)("checks $method $route against the workspace role and ministry contract", async (row) => {
  for (const actor of fixture.actors) {
    const [area, ...levels]: [AccessArea | undefined, ...AccessLevel[]] = row.grant ?? [undefined];
    const granted = actor.area === area && actor.level !== undefined && levels.includes(actor.level);
    const allowed = row.personal || row.staff.includes(actor.label) || granted;
    const before = (!actor.cookie || !allowed) && row.tables ? await snapshot(fixture, row.tables) : undefined;
    const response = await call(row, actor);
    if (before !== undefined && row.tables) {
      expect(await snapshot(fixture, row.tables), `${actor.label} changed persisted rows`).toEqual(before);
    }
    const body = await response.text();
    expect(response.status, `${actor.label}: ${body}`).toBe(actor.cookie ? allowed ? row.ok : row.denied : 401);
    expect(body).not.toContain(foreignMarker);
    expect(body).not.toContain(records.foreign.rightsId);
    if (!allowed) expect(body).not.toContain(ownMarker);
    if (allowed && row.containsFixture) expect(body).toContain(ownMarker);
    if (allowed && row.containsRightsRequest) expect(body).toContain(records.own.rightsId);
    if (actor.user && row.personal && row.method === "GET") expect(JSON.parse(body)).toEqual({ email: email(actor.user), locale: null });
  }
});

it("keeps contact identifiers from another ministry indistinguishable from missing identifiers", async () => {
  const row = matrix.find(({ route, method }) => route === "/contacts/[contactId]" && method === "GET")!;
  const owner = fixture.actors.find(({ label }) => label === "owner")!;
  const foreign = await call(row, owner, undefined, records.foreign.contactId);
  const missing = await call(row, owner, undefined, randomUUID());
  expect(foreign.status).toBe(404);
  expect(await foreign.text()).toBe(await missing.text());
});

it("does not disclose account registration to callers denied membership management", async () => {
  const row = matrix.find(({ route }) => route === "/members")!;
  for (const actor of fixture.actors.filter(({ label }) => !staff.includes(label))) {
    const existing = await call(row, actor, { email: email(fixture.people.outsider), role: "viewer" });
    const missing = await call(row, actor, { email: "matrix-unknown@example.invalid", role: "viewer" });
    expect(existing.status, actor.label).toBe(actor.cookie ? 403 : 401);
    expect(missing.status).toBe(existing.status);
    expect(await existing.text()).toBe(await missing.text());
  }
});
