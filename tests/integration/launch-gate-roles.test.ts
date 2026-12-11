import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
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
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { users } from "@/db/schema";
import { accessAreas, accessLevels, type AccessArea, type AccessLevel } from "@/lib/access-areas";
import { proxy } from "@/proxy";
import { changeMemberAccess } from "@/server/access";
import { createCampaign } from "@/server/campaigns";
import { createCommunity } from "@/server/communities";
import { createContact } from "@/server/contacts";
import { createRightsRequest } from "@/server/crm-rights-requests";
import { createCatalogItem } from "@/server/free-catalog";
import { recordGeneralGift } from "@/server/fundraising";
import { saveDraft } from "@/server/social/drafts";
import { socialRouteDeps } from "@/server/social-publish-gate";
import { putMember } from "@/server/workspaces";
import { testDatabase } from "../database";
import { launchApiInventory } from "../helpers/launch-api-inventory";
import { seedPeople } from "./social-layer-fixture";

const mail = vi.hoisted(() => ({ sendSignInCode: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/email", () => ({ sendSignInCode: mail.sendSignInCode }));
vi.mock("@/db/client", async (original) => ({ ...await original<typeof import("@/db/client")>(), getDb: () => f.db }));

const origin = "https://role-matrix.example.test";
const workspace = "/api/workspaces/[tenantId]";
const ownMarker = "Synthetic matrix record";
const foreignMarker = "Synthetic other ministry record";
const memberTarget = "matrix-editable";
const email = (user: string) => `${user}@example.invalid`;
const inventory = launchApiInventory();
const contract = readFileSync("docs/acceptance/launch-gate-roles.md", "utf8");
const idempotencyKey = () => randomUUID();

let f: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let records: { own: FixtureRecords; foreign: FixtureRecords };
type FixtureRecords = { contactId: string; campaignId: string; rightsId: string };
type Actor = { label: string; user?: string; area?: AccessArea; level?: AccessLevel; cookie?: string };
let actors: Actor[];

async function signIn(user: string, index: number) {
  const headers = { origin, "content-type": "application/json", "x-forwarded-for": `192.0.2.${index + 1}` };
  const post = (path: string, body: unknown) => authPost(new Request(`${origin}/api/auth/${path}`, {
    method: "POST", headers, body: JSON.stringify(body),
  }));
  expect((await post("email-otp/send-verification-otp", { email: email(user), type: "sign-in" })).status).toBe(200);
  const otp = mail.sendSignInCode.mock.lastCall?.[1];
  expect(otp).toMatch(/^\d{6}$/);
  const response = await post("sign-in/email-otp", { email: email(user), otp });
  expect(response.status).toBe(200);
  const cookie = response.headers.getSetCookie().find((value) => value.startsWith("__Secure-better-auth.session_token="));
  if (!cookie) throw new Error("Missing session cookie");
  return cookie.split(";")[0];
}

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-role-matrix-sign-in-secret-only");
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  vi.stubEnv("VERCEL_ENV", undefined);
  vi.stubGlobal("fetch", () => { throw new Error("Network access in the synthetic roles matrix"); });
  f = await testDatabase({ migrationOwner: true });
  people = await seedPeople(f, "matrix", "example.invalid");
  actors = [
    { label: "owner", user: people.owner }, { label: "admin", user: people.admin },
    { label: "member", user: people.member }, { label: "viewer", user: people.viewer },
    { label: "collaborator with no grant", user: "matrix-collaborator" },
    ...accessAreas.flatMap((area) => accessLevels.map((level) => ({
      label: `collaborator ${area} ${level}`, user: `matrix-${area}-${level}`, area, level,
    }))),
    { label: "non-member", user: "matrix-nonmember" }, { label: "signed out" },
    { label: "other ministry", user: people.outsider },
  ];
  const collaborators = actors.filter(({ label }) => label.startsWith("collaborator"));
  await f.db.insert(users).values(
    [...collaborators.map(({ user }) => user!), memberTarget, "matrix-nonmember"]
      .map((id) => ({ id, name: id, email: email(id) })),
  );
  for (const { user, area, level } of collaborators) {
    await putMember(f.db, people.owner, people.tenant, email(user!), "viewer");
    await changeMemberAccess(f.db, people.owner, people.tenant, { userId: user, role: "collaborator", grants: area ? { [area]: level } : {} });
  }
  await putMember(f.db, people.owner, people.tenant, email(memberTarget), "viewer");
  for (const [index, actor] of actors.entries()) if (actor.user) actor.cookie = await signIn(actor.user, index);
  const seed = async (tenant: string, user: string, marker: string, slug: string) => {
    const { id: contactId } = await createContact(f.db, user, tenant, { name: marker });
    const { id: campaignId } = await createCampaign(f.db, user, tenant, { name: marker, type: "conference" }, idempotencyKey());
    const { id: rightsId } = await createRightsRequest(f.db, user, tenant, { kind: "access", contactId });
    await createCommunity(f.db, user, tenant, { name: marker, slug });
    await createCatalogItem(f.db, user, tenant, { title: marker, slug, kind: "course", visibility: "listed" });
    await recordGeneralGift(f.db, user, tenant, { amountCents: "500", currency: "USD", confirmed: true, giftDate: "2026-03-01",
      contactId, fundName: marker, methodLabel: "Bank transfer" }, idempotencyKey());
    await saveDraft(f.db, user, tenant, { type: "post", content: marker, connectionIds: [] }, socialRouteDeps());
    return { contactId, campaignId, rightsId };
  };
  records = {
    own: await seed(people.tenant, people.owner, ownMarker, "matrix-own"),
    foreign: await seed(people.other, people.outsider, foreignMarker, "matrix-other"),
  };
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); await f?.close(); });

type MatrixRow = {
  route: string; method: string; personal?: boolean;
  handle: (request: Request, context: { params: Promise<{ tenantId: string; contactId: string; campaignId: string }> }) => Promise<Response>;
  staff: string[]; grant?: [AccessArea, ...AccessLevel[]]; ok: number; denied: 403 | 404;
  body?: () => unknown; containsFixture?: boolean; containsRightsRequest?: boolean;
};
const staff = ["owner", "admin"], writers = [...staff, "member"], readers = [...writers, "viewer"];
const matrix: MatrixRow[] = [
  { route: "/contacts", method: "GET", handle: contacts.GET, staff: writers, grant: ["crm", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/contacts", method: "POST", handle: contacts.POST, staff: writers, grant: ["crm", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new contact" }) },
  { route: "/contacts/[contactId]", method: "GET", handle: contact.GET, staff: writers, grant: ["crm", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/campaigns", method: "GET", handle: campaign.GET, staff: readers, grant: ["campaigns", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/campaigns", method: "POST", handle: campaign.POST, staff: writers, grant: ["campaigns", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new campaign", type: "conference" }) },
  { route: "/campaigns/[campaignId]", method: "GET", handle: campaignDetail.GET, staff: readers,
    grant: ["campaigns", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/communities", method: "GET", handle: community.GET, staff: readers, grant: ["communities", "view", "manage"], ok: 200, denied: 403, containsFixture: true },
  { route: "/communities", method: "POST", handle: community.POST, staff, grant: ["communities", "manage"], ok: 201, denied: 403,
    body: () => ({ name: "Synthetic matrix new community", slug: `matrix-${randomUUID()}` }) },
  { route: "/catalog", method: "GET", handle: catalog.GET, staff: readers, grant: ["catalog", "view", "manage"], ok: 200, denied: 404 },
  { route: "/catalog", method: "POST", handle: catalog.POST, staff, grant: ["catalog", "manage"], ok: 200, denied: 404,
    body: () => ({ title: "Synthetic matrix new course", kind: "course", slug: `matrix-${randomUUID()}` }) },
  { route: "/giving/ledger", method: "GET", handle: giving.GET, staff, ok: 200, denied: 403, containsFixture: true },
  { route: "/giving/donors/[contactId]/history", method: "GET", handle: donor.GET, staff, ok: 200, denied: 403 },
  { route: "/members", method: "PUT", handle: members.PUT, staff, ok: 200, denied: 403,
    body: () => ({ email: email(memberTarget), role: "viewer" }) },
  { route: "/rights-requests", method: "GET", handle: rights.GET, staff, ok: 200, denied: 403, containsRightsRequest: true },
  { route: "/rights-requests", method: "POST", handle: rights.POST, staff, ok: 201, denied: 403,
    body: () => ({ kind: "correction", contactId: records.own.contactId }) },
  { route: "/social/drafts", method: "GET", handle: social.GET, staff, grant: ["social", "manage"], ok: 200, denied: 404, containsFixture: true },
  { route: "/social/drafts", method: "POST", handle: social.POST, staff, grant: ["social", "manage"], ok: 201, denied: 404,
    body: () => ({ type: "post", content: "Synthetic matrix new draft", connectionIds: [] }) },
  { route: "/profile", personal: true, method: "GET", handle: profile.GET, staff: [], ok: 200, denied: 403 },
  { route: "/profile", personal: true, method: "PATCH", handle: profile.PATCH, staff: [], ok: 200, denied: 403,
    body: () => ({ locale: "en" }) },
];

const fullPath = (row: MatrixRow) => row.personal ? `/api${row.route}` : `${workspace}${row.route}`;

function call(row: MatrixRow, actor: Actor, body = row.body?.(), contactId = records.own.contactId) {
  const { tenant: tenantId } = people, { campaignId } = records.own;
  const path = fullPath(row).replace("[tenantId]", tenantId).replace("[contactId]", contactId).replace("[campaignId]", campaignId);
  const headers = new Headers({ origin, "content-type": "application/json", "idempotency-key": idempotencyKey() });
  if (actor.cookie) headers.set("cookie", actor.cookie);
  return row.handle(new NextRequest(`${origin}${path}`, {
    method: row.method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  }), { params: Promise.resolve({ tenantId, contactId, campaignId }) });
}

it("matches every API route and explicit method to the checked-in acceptance inventory", () => {
  const documented = [...contract.matchAll(/^\| `(\/api[^\s`]*)` \| ([A-Z, ]+) \| (.+) \|$/gm)];
  expect(documented.map(([, path, http]) => ({ path, http: http.split(", ") }))).toEqual(inventory);
  const proven = documented.flatMap(([, path, , proof]) => proof === "Pending" ? [] : proof.split(", ").map((method) => `${method} ${path}`));
  expect(proven.toSorted()).toEqual(matrix.map((row) => `${row.method} ${fullPath(row)}`).toSorted());
});

it("enforces the configured origin at ingress for every inventoried browser mutation", () => {
  const delegated = new Set([
    "/api/auth/[...all]", "/api/communities/email-feedback", "/api/communities/unsubscribe", "/api/integrations/ads/webhook/[provider]",
    "/api/integrations/social/webhook/[provider]", "/api/integrations/webhook/[provider]", "/api/newsletter/callback",
    "/api/newsletter/unsubscribe", "/api/payments/stripe/connect-webhook", "/api/qa/sign-in",
  ]);
  const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    for (const { path, http } of inventory) {
      const url = `${origin}${path.replaceAll(/\[[^\]]+\]/g, "fixture")}`;
      for (const method of http.filter((value) => ["POST", "PATCH", "PUT", "DELETE"].includes(value))) {
        const own = proxy(new NextRequest(url, { method, headers: { origin } }));
        expect(own.headers.get("x-middleware-next"), `${method} ${path}`).toBe("1");
        for (const foreign of [null, "https://foreign.example.test"]) {
          const denied = proxy(new NextRequest(url, { method, headers: foreign ? { origin: foreign } : {} }));
          expect(denied.status, `${method} ${path}`).toBe(method === "POST" && delegated.has(path) ? 200 : 403);
        }
      }
    }
  } finally { log.mockRestore(); }
});

it.each(matrix)("checks $method $route against the workspace role and ministry contract", async (row) => {
  for (const actor of actors) {
    const [area, ...levels]: [AccessArea | undefined, ...AccessLevel[]] = row.grant ?? [undefined];
    const granted = actor.area === area && actor.level !== undefined && levels.includes(actor.level);
    const allowed = row.personal || row.staff.includes(actor.label) || granted;
    const response = await call(row, actor);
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
  const owner = actors.find(({ label }) => label === "owner")!;
  const foreign = await call(row, owner, undefined, records.foreign.contactId);
  const missing = await call(row, owner, undefined, randomUUID());
  expect(foreign.status).toBe(404);
  expect(await foreign.text()).toBe(await missing.text());
});

it("does not disclose account registration to callers denied membership management", async () => {
  const row = matrix.find(({ route }) => route === "/members")!;
  for (const actor of actors.filter(({ label }) => !staff.includes(label))) {
    const existing = await call(row, actor, { email: email(people.outsider), role: "viewer" });
    const missing = await call(row, actor, { email: "matrix-unknown@example.invalid", role: "viewer" });
    expect(existing.status, actor.label).toBe(actor.cookie ? 403 : 401);
    expect(missing.status).toBe(existing.status);
    expect(await existing.text()).toBe(await missing.text());
  }
});
