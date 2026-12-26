import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { users } from "@/db/schema";
import { deleteMyAccount } from "@/server/account-deletion";
import { decideApplication } from "@/server/community-applications";
import { enterCommunity, leaveCommunity } from "@/server/community-joining";
import { memberInvitation } from "@/server/community-member-invites";
import { decideAppeal, moderateMember, submitAppeal } from "@/server/community-moderation";
import { createCommunity, grantCommunityAccess } from "@/server/communities";
import { createWorkspace, putMember } from "@/server/workspaces";
import { testDatabase } from "../database";

// 0272. A grant, rejoin or approval that waited for the person's account deletion put the deleted account back as an active member.
// Restricted migration owner (as staging and production), separate connections. Synthetic data only.
vi.mock("server-only", () => ({}));

let f: Awaited<ReturnType<typeof testDatabase>>;
let pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"];

beforeAll(async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://invites.example.invalid");
  vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-member-invites-test-key-1234567");
  f = await testDatabase({ migrationOwner: true });
  pool = new Pool({ connectionString: f.appURL, max: 8 });
  many = drizzle(pool, { schema }) as typeof many;
}, 180_000);
afterAll(async () => {
  await pool?.end();
  vi.unstubAllEnvs();
  await f?.close();
});

let serial = 0;
async function newUser() {
  const id = `gone-person-${++serial}`;
  await f.db.insert(users).values({ id, name: "Synthetic " + id, email: id + "@example.invalid", emailVerified: true });
  return id;
}
async function newCommunity(access: "open" | "apply" = "open") {
  const host = await newUser(), slug = `synthetic-gone-${serial}`;
  const tenant = (await createWorkspace(f.db, host, "Synthetic gone ministry " + serial, "creator")).tenantId;
  const id = (await createCommunity(f.db, host, tenant, { name: "Synthetic gone", slug })).id;
  await f.admin.query("update communities set status = 'published', visibility = 'listed', allow_open = $2, allow_apply = $3 where id = $1", [id, access === "open", access === "apply"]);
  const join = (user: string, invite?: string) => enterCommunity(many, user, slug, { ...(invite ? { invite } : {}), rulesVersion: 0, questionsVersion: 0, adult: true });
  return { host, slug, tenant, id, join };
}
type Community = Awaited<ReturnType<typeof newCommunity>>;
async function link(community: Community) {
  await memberInvitation(f.db, community.host, community.slug, "settings", { enabled: true });
  const result = await memberInvitation(f.db, community.host, community.slug, "get");
  if (!("url" in result)) throw new Error("Missing invite URL");
  return new URL(result.url).searchParams.get("invite")!;
}
const erase = (user: string) => deleteMyAccount(many, user, new Date(), { confirm: "DELETE" }, null);
const grant = (community: Community, user: string) => grantCommunityAccess(many, community.host, community.tenant, community.id, { userId: user });
const applicationOf = async (community: Community, user: string) =>
  (await f.admin.query("select id from community_applications where community_id = $1 and user_id = $2", [community.id, user])).rows[0].id as string;
const approve = (community: Community, application: string) => decideApplication(many, community.host, community.tenant, community.id, application, { action: "approve" });

type Failure = { status?: number; code?: string; message?: string; cause?: unknown };
const failure = (result: PromiseSettledResult<unknown>) => {
  if (result.status === "fulfilled") return null;
  let error = result.reason as Failure;
  const status = error.status;
  while (error.cause) error = error.cause as Failure;
  return { status, code: error.code, text: `${status ?? ""} ${error.code ?? ""} ${error.message ?? ""}` };
};
// A refusal is a fine outcome for the request that lost; a deadlock, a duplicate key or any other database error is not.
const faults = (results: PromiseSettledResult<unknown>[]) => results.map(failure).filter((entry) => entry && !(entry.status && entry.status < 500)).map((entry) => entry!.text);

async function nothingLeft(community: Community, user: string) {
  const row = (await f.admin.query(`select
    (select count(*)::int from community_memberships where user_id = $1) as memberships,
    (select count(*)::int from entitlements where user_id = $1 and revoked_at is null) as entitlements,
    (select count(*)::int from community_applications where user_id = $1) as applications,
    (select count(*)::int from community_appeals where user_id = $1) as appeals,
    (select member_count from communities where id = $2) as kept,
    (select count(*)::int from community_memberships where community_id = $2 and status = 'active') as actual`, [user, community.id])).rows[0];
  expect({ memberships: row.memberships, entitlements: row.entitlements, applications: row.applications, appeals: row.appeals })
    .toEqual({ memberships: 0, entitlements: 0, applications: 0, appeals: 0 });
  expect(row.kept).toBe(row.actual);
}

// Holds what account deletion holds on the person, starts the other request, then finishes as a deletion does: it waited, so it must refuse.
async function duringDeletion(user: string, start: () => Promise<unknown>) {
  const deletion = await f.admin.connect();
  try {
    await deletion.query("begin");
    await deletion.query("select 1 from users where id = $1 for update", [user]);
    const request = Promise.allSettled([start()]);
    await new Promise((resolve) => setTimeout(resolve, 700));
    await deletion.query("delete from entitlements where user_id = $1", [user]);
    await deletion.query("delete from community_applications where user_id = $1", [user]);
    await deletion.query("delete from community_memberships where user_id = $1", [user]);
    await deletion.query("update users set name = '', email = 'deleted-' || gen_random_uuid() || '@deleted.invalid', email_verified = false where id = $1", [user]);
    await deletion.query("insert into account_deletions (user_id, reference) values ($1, gen_random_uuid())", [user]);
    await deletion.query("commit");
    return (await request)[0];
  } finally {
    await deletion.query("rollback").catch(() => undefined);
    deletion.release();
  }
}

it.each(["grant", "join", "link join", "application", "approval"] as const)("refuses a %s that waited for the person's account deletion", async (kind) => {
  const community = await newCommunity(kind === "application" || kind === "approval" ? "apply" : "open");
  const person = await newUser();
  const token = kind === "link join" ? await link(community) : undefined;
  if (kind === "approval") await community.join(person);
  const application = kind === "approval" ? await applicationOf(community, person) : "";
  const result = await duringDeletion(person, () => kind === "grant" ? grant(community, person)
    : kind === "approval" ? approve(community, application) : community.join(person, token));
  expect(result.status).toBe("rejected");
  expect(faults([result])).toEqual([]);
  await nothingLeft(community, person);
});

const offsets = [0, 0, 2, 4, 6, 9, 12, 20];
const after = <T>(milliseconds: number, run: () => Promise<T>) => new Promise((resolve) => setTimeout(resolve, milliseconds)).then(run);
// Both orders: the deletion first by `offset`, then the other request first.
const race = (deletion: () => Promise<unknown>, other: () => Promise<unknown>, round: number) => {
  const offset = offsets[round % offsets.length];
  return Promise.allSettled(round < offsets.length ? [deletion(), after(offset, other)] : [after(offset, deletion), other()]);
};

it.each(["grant", "rejoin", "link rejoin", "ban", "leave", "approval", "appeal approval"] as const)("survives an account deletion at the same time as a %s", async (kind) => {
  const community = await newCommunity(kind === "approval" ? "apply" : "open");
  const token = kind === "link rejoin" ? await link(community) : undefined;
  for (let round = 0; round < offsets.length * 2; round++) {
    const person = await newUser();
    await community.join(person);
    if (kind === "rejoin" || kind === "link rejoin") await leaveCommunity(many, person, community.slug, {});
    let other: () => Promise<unknown> = () => community.join(person, token);
    if (kind === "grant") other = () => grant(community, person);
    if (kind === "leave") other = () => leaveCommunity(many, person, community.slug, {});
    if (kind === "ban") other = () => moderateMember(many, community.host, community.slug, { userId: person, action: "ban" });
    if (kind === "approval") { const application = await applicationOf(community, person); other = () => approve(community, application); }
    if (kind === "appeal approval") {
      await moderateMember(many, community.host, community.slug, { userId: person, action: "ban" });
      await submitAppeal(many, person, { slug: community.slug, message: "Synthetic appeal" });
      const appealId = (await f.admin.query("select id from community_appeals where user_id = $1", [person])).rows[0].id as string;
      other = () => decideAppeal(many, community.host, community.slug, { appealId, decision: "approve" });
    }
    const results = await race(() => erase(person), other, round);
    expect(faults(results), `round ${round}`).toEqual([]);
    expect(results.map((result) => result.status)).toContain("fulfilled");
    await nothingLeft(community, person);
  }
});

// The ministry side: account deletion locks the owner rows of every ministry the person belongs to, and a grant holds the owner's own row.
it("grants and deletes a member of the granting ministry at the same time", async () => {
  const community = await newCommunity();
  for (let round = 0; round < offsets.length * 2; round++) {
    const person = await newUser();
    await putMember(f.db, community.host, community.tenant, person + "@example.invalid", "admin");
    const results = await race(() => erase(person), () => grant(community, person), round);
    expect(faults(results), `round ${round}`).toEqual([]);
    await nothingLeft(community, person);
  }
});

it("approves an application and grants the same person at once without a duplicate key", async () => {
  const community = await newCommunity("apply");
  for (let round = 0; round < 30; round++) {
    const person = await newUser();
    await community.join(person);
    const application = await applicationOf(community, person);
    const results = await Promise.allSettled([approve(community, application), grant(community, person)]);
    expect(results.map(failure).filter(Boolean), `round ${round}`).toEqual([]);
    expect((await f.admin.query("select status from community_memberships where community_id = $1 and user_id = $2", [community.id, person])).rows).toEqual([{ status: "active" }]);
  }
});
