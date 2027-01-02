import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace } from "../../src/server/workspaces";
import { createCommunity } from "../../src/server/communities";
import { listEvents, nextPublishedEvent, saveEvent, transitionEvent } from "../../src/server/events";

// The community Overview shows one coming event. Reading only as far as that one must show the same event as reading all 99 days.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string, community: string;
const day = 86_400_000;
const now = Date.now();

async function event(startsIn: number, { publish = true, linked = true, lasts = 1 / 24 } = {}) {
  const id = randomUUID();
  await saveEvent(f.db, "n-owner", tenant, id, { version: 0, title: `In ${startsIn}`, description: "Synthetic.", timeZone: "UTC", capacity: 10,
    startsAt: new Date(now + startsIn * day).toISOString(), endsAt: new Date(now + (startsIn + lasts) * day).toISOString() });
  if (linked) await f.admin.query("insert into community_event_links(tenant_id,event_id,community_id) values ($1,$2,$3)", [tenant, id, community]);
  if (publish) await transitionEvent(f.db, "n-owner", tenant, id, { action: "publish", version: 1 });
  return id;
}
/** What the Overview showed before: the first published one of the whole 99 days. */
async function before(user: string) {
  const list = await listEvents(f.db, user, tenant, { from: new Date(now).toISOString(), to: new Date(now + 99 * day).toISOString() }) as { id: string; status: string }[];
  return list.find((item) => item.status === "published")?.id ?? null;
}
async function same(expected: string | null) {
  for (const user of ["n-owner", "n-member", "n-outsider"]) {
    const found = (await nextPublishedEvent(f.db, user, tenant, now))?.id ?? null;
    expect(found, user).toBe(await before(user));
    if (user !== "n-outsider") expect(found, user).toBe(expected);
  }
}

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["n-owner", "n-member", "n-outsider"].map((id) => ({ id, name: id, email: `${id}@example.test`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "n-owner", "Next ministry", "church")).tenantId;
  community = (await createCommunity(f.db, "n-owner", tenant, { name: "Next circle", slug: "next-circle" })).id;
  await f.admin.query("update communities set status='published' where tenant_id=$1", [tenant]);
  await f.admin.query("insert into community_memberships (tenant_id,community_id,user_id,role,status) values ($1,$2,'n-member','member','active')", [tenant, community]);
  await f.admin.query("insert into entitlements (tenant_id,user_id,resource_type,resource_id,source) values ($1,'n-member','community',$2,'admin_grant')", [tenant, community]);
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

describe("the next event of the Overview", () => {
  it("is the same one however far off it is", async () => {
    await same(null);
    // Beyond the 99 days: none, as before.
    await event(120);
    await same(null);
    // Each nearer one takes over: 50 days, 10 days, 2 days, then one already running that started weeks ago.
    for (const startsIn of [50, 10, 2]) await same(await event(startsIn));
    await same(await event(-20, { lasts: 21 }));
  });
  it("skips a draft and, for a member, an event shown in no community of theirs", async () => {
    await event(-30, { publish: false, lasts: 31 });
    const hidden = await event(-40, { linked: false, lasts: 41 });
    expect((await nextPublishedEvent(f.db, "n-owner", tenant, now))?.id).toBe(hidden);
    expect((await nextPublishedEvent(f.db, "n-member", tenant, now))?.id).not.toBe(hidden);
    for (const user of ["n-owner", "n-member", "n-outsider"]) expect((await nextPublishedEvent(f.db, user, tenant, now))?.id ?? null, user).toBe(await before(user));
  });
});
