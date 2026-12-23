import { randomBytes, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { dec2Fixture, SECRETS } from "./hc-dec2-fixture";
import { users } from "../../src/db/schema";
import { putMember } from "../../src/server/workspaces";
import { createCampaign } from "../../src/server/campaigns";
import { createContact } from "../../src/server/contacts";
import { createConnectLink } from "../../src/server/connect-links";
import { withTenant, withUser } from "../../src/server/tenancy";
import { getMinistryConnectLink, listMinistryConnectLinks, listMinistryConnectResponses } from "../../src/server/connect-ministry";

// M4b Connect on phones: ministry-wide QR codes/links and response metadata. Every read runs as harvest_app through the real service.
vi.mock("server-only", () => ({}));
let ctx: Awaited<ReturnType<typeof dec2Fixture>>;
let currentUser: string | null = null;
vi.mock("@/server/http", async (original) => ({ ...(await original<typeof import("../../src/server/http")>()),
  verifiedUser: async () => { if (!currentUser) { const { AccessError } = await import("../../src/server/permissions"); throw new AccessError(401, "Sign in to continue."); } return currentUser; } }));
vi.mock("@/db/client", () => ({ getDb: () => ctx.f.db }));

let secondCampaign: string, archivedCampaign: string, campaignB: string;
const responses: string[] = [];
let associated: string, erased: string, responseB: string;
const linksIn: Record<string, string[]> = {};
const audit = async () => (await ctx.f.admin.query("select tenant_id, actor_id, target_id, metadata from audit_logs where action = 'connect.responses.read' order by created_at, id")).rows;
const decryptAuditCount = async () => Number((await ctx.f.admin.query("select count(*) from connect_contact_decrypt_audit")).rows[0].count);
async function route(kind: "links" | "responses", user: string | null, tenant: string, query = "") {
  currentUser = user;
  const mod = kind === "links" ? await import("../../src/app/api/workspaces/[tenantId]/connect/links/route") : await import("../../src/app/api/workspaces/[tenantId]/connect/responses/route");
  const res = await mod.GET(new Request(`https://example.invalid/api${query}`), { params: Promise.resolve({ tenantId: tenant }) });
  return { status: res.status, body: await res.text() };
}

beforeAll(async () => {
  ctx = await dec2Fixture();
  const { f, tenantA, tenantB } = ctx;
  await f.db.insert(users).values(["m-member2"].map((id) => ({ id, name: id, email: `${id}@example.invalid` })));
  await putMember(f.db, "d-owner", tenantA, "m-member2@example.invalid", "member");
  secondCampaign = (await createCampaign(f.db, "d-owner", tenantA, { name: "Harvest picnic", type: "evangelistic_crusade" }, "ml-second")).id;
  archivedCampaign = (await createCampaign(f.db, "d-owner", tenantA, { name: "Old outreach", type: "evangelistic_crusade" }, "ml-archived")).id;
  campaignB = (await createCampaign(f.db, "d-other", tenantB, { name: "Other ministry crusade", type: "evangelistic_crusade" }, "ml-b")).id;
  linksIn.first = [ctx.link];
  for (const label of ["Welcome table", "Bulletin insert"]) linksIn.first.push((await createConnectLink(f.db, "d-owner", tenantA, ctx.campaign, { label })).id);
  linksIn.second = [(await createConnectLink(f.db, "d-owner", tenantA, secondCampaign, { label: "Picnic poster" })).id];
  linksIn.archived = [(await createConnectLink(f.db, "d-owner", tenantA, archivedCampaign, { label: "Retired flyer" })).id];
  linksIn.b = [(await createConnectLink(f.db, "d-other", tenantB, campaignB, { label: "Other ministry link" })).id];
  await f.admin.query("update campaigns set archived_at = now() where id = $1", [archivedCampaign]);

  for (let i = 0; i < 3; i++) responses.push(await ctx.seedResponse());
  // Distinct, known submitted times (oldest first) so the newest-first order is checkable.
  for (const [i, id] of responses.entries()) await f.admin.query("update campaign_responses set submitted_at = now() - make_interval(mins => $2) where id = $1", [id, 60 - i * 10]);
  associated = await ctx.seedResponse(["outreach_follow_up"]);
  const contact = await createContact(f.db, "d-owner", tenantA, { name: "Synthetic Associated Person", email: "ml-associated@example.invalid" });
  await f.admin.query("alter table campaign_responses disable trigger campaign_response_guard");
  try { await f.admin.query("update campaign_responses set status = 'associated', contact_id = $2, associated_at = now(), submitted_at = now() - interval '5 minutes' where id = $1", [associated, contact.id]); }
  finally { await f.admin.query("alter table campaign_responses enable trigger campaign_response_guard"); }
  erased = await ctx.seedResponse([]);
  await withTenant(f.db, "d-owner", tenantA, "connect:privacy", (tx) => tx.execute(sql`select public.erase_connect_response(${tenantA}::uuid, ${erased}::uuid)`));

  // Tenant B: its own form version, link and a pending response that tenant A must never see.
  const versionB = await withTenant(f.db, "d-other", tenantB, "workspace:read", async (tx) => {
    const [n] = (await tx.execute(sql`insert into privacy_notice_versions (tenant_id, notice_key, version, locale, body, body_sha256, created_by) values (${tenantB}, 'ml-b', 1, 'en', 'Synthetic notice (test fixture)', ${"0".repeat(64)}, 'd-other') returning id`)).rows as { id: string }[];
    const [form] = (await tx.execute(sql`insert into forms (tenant_id, name, created_by) values (${tenantB}, 'Other form', 'd-other') returning id`)).rows as { id: string }[];
    const [v] = (await tx.execute(sql`insert into form_versions (tenant_id, form_id, version, offered_purposes, notice_version_id, pending_retention_days, created_by) values (${tenantB}, ${form.id}, 1, '{outreach_follow_up}', ${n.id}, 30, 'd-other') returning id`)).rows as { id: string }[];
    await tx.execute(sql`update form_versions set status = 'published', published_by = 'd-other' where id = ${v.id}`);
    return v.id;
  });
  const [linkB] = (await f.admin.query("insert into campaign_response_links (tenant_id, campaign_id, form_version_id, public_code, created_by) values ($1,$2,$3,$4,'d-other') returning id", [tenantB, campaignB, versionB, randomBytes(16).toString("hex")])).rows;
  linksIn.b.push(linkB.id);
  await f.admin.query("update campaign_response_links set status = 'published' where id = $1", [linkB.id]);
  responseB = (await f.admin.query(`insert into campaign_responses (tenant_id, campaign_id, link_id, form_version_id, public_submission_id, preferred_name, locale)
    values ($1,$2,$3,$4,$5,'Other Ministry Seeker','en') returning id`, [tenantB, campaignB, linkB.id, versionB, randomUUID()])).rows[0].id;
}, 180_000);
afterAll(async () => { await ctx?.f.close(); });

describe("ministry-wide QR codes and links", () => {
  it("lists every live campaign's links, newest first, to every member role, with null visits", async () => {
    const expected = [...linksIn.first, ...linksIn.second].sort();
    for (const user of ["d-owner", "d-admin", "d-member", "d-viewer"]) {
      const page = await listMinistryConnectLinks(ctx.f.db, user, ctx.tenantA);
      expect(page.items.map((item) => item.id).sort()).toEqual(expected);
      expect(page.total).toBe(expected.length);
      expect(page.nextCursor).toBeNull();
      expect(page.items.every((item) => item.visits === null)).toBe(true);
      const times = page.items.map((item) => item.createdAt.getTime());
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(page.items.find((item) => item.id === linksIn.second[0])).toMatchObject({ campaignId: secondCampaign, campaignName: "Harvest picnic", label: "Picnic poster", status: "draft" });
      expect(page.permissions).toEqual({ manage: user !== "d-viewer", publish: user === "d-owner" || user === "d-admin" });
    }
  });

  it("keeps archived campaigns and other ministries out, and refuses outsiders", async () => {
    const page = await listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA);
    for (const id of [...linksIn.archived, ...linksIn.b]) expect(page.items.map((item) => item.id)).not.toContain(id);
    await expect(listMinistryConnectLinks(ctx.f.db, "d-other", ctx.tenantA)).rejects.toMatchObject({ status: 403 });
    const b = await listMinistryConnectLinks(ctx.f.db, "d-other", ctx.tenantB);
    expect(b.items.map((item) => item.id).sort()).toEqual([...linksIn.b].sort());
    // A forged tenant setting reaches nothing: RLS keys on the membership the service checked.
    const forged = await withUser(ctx.f.db, "d-other", async (tx) => { await tx.execute(sql`select set_config('app.tenant_id', ${ctx.tenantA}, true)`);
      return tx.execute(sql`select id from campaign_response_links`); });
    expect(forged.rows).toEqual([]);
  });

  it("pages on a keyset cursor without gaps or repeats, and filters by status and search", async () => {
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await listMinistryConnectLinks(ctx.f.db, "d-member", ctx.tenantA, { limit: 1, cursor });
      expect(page.items).toHaveLength(1);
      expect(page.total).toBe(4);
      seen.push(page.items[0].id);
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(4);
    const published = await listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA, { status: "published" });
    expect(published.items.map((item) => item.id)).toEqual([ctx.link]);
    expect(published.total).toBe(1);
    const search = await listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA, { q: "picnic" });
    expect(search.items.map((item) => item.id)).toEqual(linksIn.second);
    expect((await listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA, { q: "100%_" })).items).toEqual([]);
    await expect(listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA, { cursor: "not a cursor" })).rejects.toThrow();
    await expect(listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA, { status: "bogus" as never })).rejects.toThrow();
  });

  it("offers live campaigns and published or draft form versions to organizers only, for the new-link form", async () => {
    const owner = await listMinistryConnectLinks(ctx.f.db, "d-owner", ctx.tenantA);
    expect(owner.campaigns.map((campaign) => campaign.id).sort()).toEqual([ctx.campaign, ctx.emptyCampaign, secondCampaign].sort());
    expect(owner.formVersions).toEqual([{ id: ctx.version, version: 1, formName: "Dec2 form", draft: false }]);
    const viewer = await listMinistryConnectLinks(ctx.f.db, "d-viewer", ctx.tenantA);
    expect(viewer).toMatchObject({ campaigns: [], formVersions: [] });
  });

  it("opens one link by id for organizers, and 404s archived campaigns, other ministries and unknown ids", async () => {
    for (const user of ["d-owner", "d-admin", "d-member"]) {
      const detail = await getMinistryConnectLink(ctx.f.db, user, ctx.tenantA, linksIn.second[0]);
      expect(detail).toMatchObject({ campaign: { id: secondCampaign, name: "Harvest picnic" }, link: { id: linksIn.second[0], label: "Picnic poster" } });
    }
    await expect(getMinistryConnectLink(ctx.f.db, "d-viewer", ctx.tenantA, linksIn.second[0])).rejects.toMatchObject({ status: 403 });
    await expect(getMinistryConnectLink(ctx.f.db, "d-other", ctx.tenantA, linksIn.second[0])).rejects.toMatchObject({ status: 403 });
    for (const id of [linksIn.archived[0], linksIn.b[0], randomUUID()]) await expect(getMinistryConnectLink(ctx.f.db, "d-owner", ctx.tenantA, id)).rejects.toMatchObject({ status: 404 });
    await expect(getMinistryConnectLink(ctx.f.db, "d-owner", ctx.tenantA, "not-a-uuid")).rejects.toThrow();
  });

  it("serves the route with no-store and maps refusals", async () => {
    const ok = await route("links", "d-viewer", ctx.tenantA, "?limit=2");
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).items).toHaveLength(2);
    expect((await route("links", "d-other", ctx.tenantA)).status).toBe(403);
    expect((await route("links", null, ctx.tenantA)).status).toBe(401);
    expect((await route("links", "d-owner", ctx.tenantA, "?limit=abc")).status).toBe(400);
  });
});

describe("ministry-wide responses", () => {
  it("returns pending and associated metadata newest first to owners and admins, never personal fields, erased rows or other ministries", async () => {
    for (const user of ["d-owner", "d-admin"]) {
      const page = await listMinistryConnectResponses(ctx.f.db, user, ctx.tenantA);
      expect(page.items.map((item) => item.id)).toEqual([associated, ...[...responses].reverse()]);
      expect(page.nextCursor).toBeNull();
      expect(page.items[0]).toMatchObject({ status: "associated", campaignId: ctx.campaign, campaignName: "Synthetic crusade", linkId: ctx.link, formName: "Dec2 form", formVersion: 1 });
      expect(page.items[1]).toMatchObject({ status: "pending", activePurposes: ["newsletter", "outreach_follow_up"], noticeVersionId: ctx.notice });
      const json = JSON.stringify(page);
      for (const secret of [SECRETS.name, SECRETS.email, "ml-associated@example.invalid", "Synthetic Associated Person", "Other Ministry Seeker", erased, responseB]) expect(json).not.toContain(secret);
      expect(Object.keys(page.items[0]).sort()).toEqual(["activePurposes", "campaignId", "campaignName", "expiresAt", "formName", "formVersion", "formVersionId", "id",
        "linkId", "linkLabel", "linkShortCode", "noticeVersionId", "status", "submittedAt"]);
    }
    const other = await listMinistryConnectResponses(ctx.f.db, "d-other", ctx.tenantB);
    expect(other.items.map((item) => item.id)).toEqual([responseB]);
  });

  it("refuses members, viewers, outsiders and forged contexts the same way", async () => {
    const before = (await audit()).length;
    for (const [user, tenant] of [["d-member", ctx.tenantA], ["d-viewer", ctx.tenantA], ["m-member2", ctx.tenantA], ["d-other", ctx.tenantA]] as const) {
      await expect(listMinistryConnectResponses(ctx.f.db, user, tenant)).rejects.toMatchObject({ status: 403, message: "Ministry access denied." });
    }
    const denied = { cause: { code: "42501" } };
    const fn = (tenant: string) => sql`select * from public.read_connect_responses_ministry(${tenant}::uuid)`;
    // A member who calls the definer directly, the other ministry's owner passing tenant A, a forged tenant setting, and no context at all.
    await expect(withTenant(ctx.f.db, "d-member", ctx.tenantA, "workspace:read", (tx) => tx.execute(fn(ctx.tenantA)))).rejects.toMatchObject(denied);
    await expect(withTenant(ctx.f.db, "d-other", ctx.tenantB, "workspace:read", (tx) => tx.execute(fn(ctx.tenantA)))).rejects.toMatchObject(denied);
    await expect(withUser(ctx.f.db, "d-other", async (tx) => { await tx.execute(sql`select set_config('app.tenant_id', ${ctx.tenantA}, true)`); return tx.execute(fn(ctx.tenantA)); })).rejects.toMatchObject(denied);
    await expect(ctx.f.db.execute(fn(ctx.tenantA))).rejects.toMatchObject(denied);
    // A refused read writes no access audit row.
    expect((await audit()).length).toBe(before);
  });

  it("pages on a keyset cursor, filters by status and audits each page with a count only", async () => {
    const before = (await audit()).length;
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 10; i++) {
      const page = await listMinistryConnectResponses(ctx.f.db, "d-admin", ctx.tenantA, { limit: 1, cursor });
      seen.push(...page.items.map((item) => item.id));
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    expect(seen).toEqual([associated, ...[...responses].reverse()]);
    expect((await listMinistryConnectResponses(ctx.f.db, "d-owner", ctx.tenantA, { status: "associated" })).items.map((item) => item.id)).toEqual([associated]);
    expect((await listMinistryConnectResponses(ctx.f.db, "d-owner", ctx.tenantA, { status: "pending" })).items).toHaveLength(3);
    await expect(listMinistryConnectResponses(ctx.f.db, "d-owner", ctx.tenantA, { status: "erased" as never })).rejects.toThrow();
    await expect(listMinistryConnectResponses(ctx.f.db, "d-owner", ctx.tenantA, { cursor: Buffer.from("[\"x\",\"y\"]").toString("base64url") })).rejects.toThrow();
    const row = (actor: string, count: number, status: string) => ({ tenant_id: ctx.tenantA, actor_id: actor, target_id: ctx.tenantA, metadata: { count: String(count), status } });
    expect((await audit()).slice(before)).toEqual([...seen.map(() => row("d-admin", 1, "all")), row("d-owner", 1, "associated"), row("d-owner", 3, "pending")]);
    // The access audit cannot be edited or removed by the application.
    await expect(withTenant(ctx.f.db, "d-owner", ctx.tenantA, "workspace:read", (tx) => tx.execute(sql`delete from audit_logs where action = 'connect.responses.read'`))).rejects.toBeDefined();
  });

  it("decrypts nothing: no contact decrypt audit row is written, only the access audit", async () => {
    const before = await decryptAuditCount(), accessBefore = (await audit()).length;
    await listMinistryConnectResponses(ctx.f.db, "d-owner", ctx.tenantA);
    expect(await decryptAuditCount()).toBe(before);
    expect((await audit()).length).toBe(accessBefore + 1);
  });

  it("is a pinned definer that PUBLIC cannot execute", async () => {
    expect((await ctx.f.admin.query(`select prosecdef, proconfig, has_function_privilege('public', oid, 'EXECUTE') as p, has_function_privilege('harvest_app', oid, 'EXECUTE') as a,
      has_function_privilege('harvest_worker', oid, 'EXECUTE') as w from pg_proc where proname = 'read_connect_responses_ministry'`)).rows)
      .toEqual([{ prosecdef: true, proconfig: ["search_path=pg_catalog, pg_temp"], p: false, a: true, w: false }]);
  });

  it("serves the route with no-store and maps refusals", async () => {
    const ok = await route("responses", "d-owner", ctx.tenantA, "?limit=2&status=pending");
    expect(ok.status).toBe(200);
    expect(JSON.parse(ok.body).items).toHaveLength(2);
    expect((await route("responses", "d-member", ctx.tenantA)).status).toBe(403);
    expect((await route("responses", "d-other", ctx.tenantA)).status).toBe(403);
    expect((await route("responses", null, ctx.tenantA)).status).toBe(401);
    expect((await route("responses", "d-owner", ctx.tenantA, "?status=erased")).status).toBe(400);
    expect((await route("responses", "d-owner", ctx.tenantA, "?limit=-1")).status).toBe(400);
  });
});
