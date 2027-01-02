import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { createCommunity, activeMemberCounts, listCommunities } from "../../src/server/communities";
import { eventCommunityIds, eventJoinLink, getEvent, saveEvent, setEventPlacement, transitionEvent, eventSeries } from "../../src/server/events";
import { getEventPublicPage, setEventPublicPage } from "../../src/server/public-events";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

// A helper who may create and publish an event may also open and edit it: one rule for page, server and database.
vi.mock("server-only", () => ({}));
const owner = "helper-owner", helper = "helper-manage", looking = "helper-read", other = "helper-other", plain = "helper-member";
let f: Awaited<ReturnType<typeof testDatabase>>, tenantId: string, communityId: string;
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe.each([["an owner under row rules", true], ["an owner that bypasses row rules", false]])("%s", (_, restricted) => {
  beforeAll(async () => {
    vi.stubEnv("HARVEST_EVENTS_MODE", "enabled"); vi.stubEnv("HARVEST_COMMUNITIES_MODE", "enabled");
    f = await testDatabase({ migrationOwner: restricted });
    await f.db.insert(schema.users).values([owner, helper, looking, other, plain].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
    tenantId = (await createWorkspace(f.db, owner, "Synthetic helper ministry", "church")).tenantId;
    await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'collaborator'),($1,$3,'collaborator'),($1,$4,'collaborator'),($1,$5,'member')", [tenantId, helper, looking, other, plain]);
    await f.admin.query("insert into workspace_member_access (tenant_id,user_id,area,level,granted_by) values ($1,$2,'communities','manage',$5),($1,$3,'communities','view',$5),($1,$4,'crm','manage',$5)", [tenantId, helper, looking, other, owner]);
    communityId = (await createCommunity(f.db, owner, tenantId, { name: "Synthetic group", slug: "helper-synthetic" })).id;
    await f.admin.query("update communities set status = 'published' where id = $1", [communityId]);
  }, 120_000);
  afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); });

  it("lets a helper with Communities at manage create, open, edit, publish and list an event", async () => {
    const id = randomUUID();
    await saveEvent(f.db, helper, tenantId, id, { version: 0, title: "Helper event", timeZone: "UTC", startsAt: at(30), endsAt: at(31) });
    // Everything the edit page reads.
    const event = await getEvent(f.db, helper, tenantId, id);
    await eventJoinLink(f.db, helper, tenantId, id, true).catch((error: { status?: number }) => { if (error.status !== 404) throw error; });
    expect(await getEventPublicPage(f.db, helper, tenantId, id)).toMatchObject({ listed: false });
    expect((await listCommunities(f.db, helper, tenantId)).map((row) => row.id)).toEqual([communityId]);
    await activeMemberCounts(f.db, helper, tenantId, [communityId]);
    expect(await eventCommunityIds(f.db, helper, tenantId, id)).toEqual([]);
    // And everything it changes.
    await setEventPlacement(f.db, helper, tenantId, id, communityId, true);
    expect(await eventCommunityIds(f.db, helper, tenantId, id)).toEqual([communityId]);
    await transitionEvent(f.db, helper, tenantId, id, { action: "publish", version: event.version });
    expect(await setEventPublicPage(f.db, helper, tenantId, id, { listed: true, online: false, showLocation: false })).toMatchObject({ listed: true });
    await eventSeries(f.db, helper, tenantId, id);
  });

  it("opens none of it to anyone who may not create an event", async () => {
    const id = randomUUID();
    await saveEvent(f.db, owner, tenantId, id, { version: 0, title: "Owner event", timeZone: "UTC", startsAt: at(30), endsAt: at(31) });
    for (const user of [looking, other, plain]) {
      await expect(saveEvent(f.db, user, tenantId, randomUUID(), { version: 0, title: "No", timeZone: "UTC", startsAt: at(30), endsAt: at(31) }), user).rejects.toMatchObject({ status: 404 });
      await expect(eventCommunityIds(f.db, user, tenantId, id), user).rejects.toMatchObject({ status: 404 });
      await expect(getEventPublicPage(f.db, user, tenantId, id), user).rejects.toMatchObject({ status: 404 });
      await expect(setEventPlacement(f.db, user, tenantId, id, communityId, true), user).rejects.toMatchObject({ status: 404 });
    }
  });
});
