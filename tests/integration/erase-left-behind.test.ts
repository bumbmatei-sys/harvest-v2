import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createContact, eraseContact } from "../../src/server/contacts";
import * as schema from "../../src/db/schema";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";
import { testDatabase } from "../database";

// Deleting an account and erasing a person leave no address, author or file name of theirs behind, and touch nobody else's, under either kind of owner.
describe.each([["an owner bound by row rules", true], ["an owner that bypasses them", false]] as const)("%s", (_name, restricted) => {
  let f: Awaited<ReturnType<typeof testDatabase>>;
  const owner = "left-owner", second = "left-second", leaver = "left-leaver", stayer = "left-stayer";
  const address = (user: string) => `${user}@example.test`;
  let tenant: string, other: string, draft: string, otherDraft: string, event: { community: string; event: string };
  const hash = () => randomUUID().replace(/-/g, "").repeat(2);

  async function invitation(ministry: string, by: string, email: string, status: string, acceptedBy: string | null = null) {
    const id = randomUUID(), done = status === "pending" ? null : new Date();
    await f.admin.query(`insert into workspace_invitations (tenant_id,id,email,role,grants,can_manage_admins,token_hash,status,created_by,created_at,expires_at,responded_at,accepted_by)
      values ($1,$2,$3,'member','{}',false,$4,$5,$6,now(),now() + interval '14 days',$7,$8)`, [ministry, id, email, hash(), status, by, done, acceptedBy]);
    return id;
  }
  async function campaign(ministry: string, draftId: string, by: string, email: string, status: string, acceptedBy: string | null = null) {
    const id = randomUUID(), done = status === "pending" ? null : new Date();
    await f.admin.query(`insert into campaign_draft_invitations (tenant_id,id,draft_id,department,role,kind,email,token_hash,status,created_by,created_at,expires_at,responded_at,accepted_by)
      values ($1,$2,$3,'volunteers','member','email',$4,$5,$6,$7,now(),now() + interval '14 days',$8,$9)`, [ministry, id, draftId, email, hash(), status, by, done, acceptedBy]);
    return id;
  }
  const one = async (table: string, id: string) => (await f.admin.query(`select * from ${table} where id = $1`, [id])).rows[0];

  beforeAll(async () => {
    f = await testDatabase({ migrationOwner: restricted });
    await f.db.insert(schema.users).values([owner, second, leaver, stayer].map((id) => ({ id, name: id, email: address(id), emailVerified: true })));
    tenant = (await createLegacyWorkspace(f.db, owner, "Left behind")).tenantId;
    other = (await createLegacyWorkspace(f.db, second, "Left elsewhere")).tenantId;
    draft = randomUUID(); otherDraft = randomUUID();
    for (const [ministry, id, by] of [[tenant, draft, owner], [other, otherDraft, second]]) {
      await f.admin.query("insert into campaign_drafts (tenant_id,id,departments,created_by,client_key,budget,outreach) values ($1,$2,array['volunteers'],$3,$4,'{}','{}')", [ministry, id, by, randomUUID()]);
    }
  }, 240_000);
  afterAll(async () => { await f?.close(); });

  it("erases only that ministry's open invitations to the erased person's own addresses", async () => {
    const person = await createContact(f.db, owner, tenant, { name: "Erased", email: "erased@example.test" });
    await createContact(f.db, second, other, { name: "Erased", email: "erased@example.test" });
    const mine = [await invitation(tenant, owner, "erased@example.test", "pending"), await campaign(tenant, draft, owner, "erased@example.test", "pending")];
    const theirs = [await invitation(tenant, owner, "neighbour@example.test", "pending"), await campaign(tenant, draft, owner, "neighbour@example.test", "pending")];
    const far = [await invitation(other, second, "erased@example.test", "pending"), await campaign(other, otherDraft, second, "erased@example.test", "pending")];
    await eraseContact(f.db, owner, tenant, person.id);
    for (const [index, table] of ["workspace_invitations", "campaign_draft_invitations"].entries()) {
      expect(await one(table, mine[index])).toMatchObject({ status: "revoked", email: expect.stringMatching(/^deleted-.*@deleted\.invalid$/) });
      expect(await one(table, theirs[index])).toMatchObject({ status: "pending", email: "neighbour@example.test" });
      expect(await one(table, far[index])).toMatchObject({ status: "pending", email: "erased@example.test" });
    }
  });

  it("account deletion keeps no address, comment author, notice or file name", async () => {
    const answered = [
      ["workspace_invitations", await invitation(tenant, owner, address(leaver), "accepted", leaver)],
      ["workspace_invitations", await invitation(other, second, address(leaver), "declined")],
      ["campaign_draft_invitations", await campaign(tenant, draft, owner, address(leaver), "accepted", leaver)],
    ] as const;
    const kept = [
      ["workspace_invitations", await invitation(tenant, owner, address(stayer), "accepted", stayer)],
      ["campaign_draft_invitations", await campaign(tenant, draft, owner, address(stayer), "accepted", stayer)],
    ] as const;
    for (const user of [leaver, stayer]) {
      await f.admin.query("insert into platform_invitations (id,email,role,token_hash,invited_by,created_at,expires_at) values ($1,$2,'helper',$3,$4,now(),now() + interval '7 days')", [randomUUID(), address(user), hash(), owner]);
      await f.admin.query("insert into ministry_intake_notices (tenant_id,recipient_user_id,kind,ends_at) values ($1,$2,'started',now())", [tenant, user]);
      await f.admin.query("insert into file_scans (id,tenant_id,table_name,file_id,object_key,checksum,name,mime,size,uploader_id,state,attempts,next_try,receipts) values ($1,$2,'files',$3,$4,$5,$6,'text/plain',1,$7,'clean',0,now(),'{}')",
        [randomUUID(), tenant, randomUUID(), `k/${user}`, "c".repeat(64), `${user} diary.txt`, user]);
    }
    const community = randomUUID(), live = randomUUID();
    await f.admin.query("insert into communities (tenant_id,id,name,slug,created_by) values ($1,$2,'Circle',$3,$4)", [tenant, community, `left-${restricted ? "b" : "f"}`, owner]);
    await f.admin.query("insert into community_live_events (tenant_id,community_id,id,title,provider_video_id,scheduled_start,state,created_by) values ($1,$2,$3,'Live','abcdefghijk',now(),'scheduled',$4)", [tenant, community, live, owner]);
    event = { community, event: live };
    for (const [index, user] of [leaver, stayer].entries()) {
      await f.admin.query("insert into community_live_comments (id,tenant_id,community_id,event_id,author_id,client_id,body,body_hash,state,was_visible,seq,rev) values ($1,$2,$3,$4,$5,$6,'Amen',$7,'visible',true,$8,$8)",
        [randomUUID(), tenant, event.community, event.event, user, randomUUID(), "a".repeat(64), index + 1]);
    }
    await f.db.transaction(async (tx) => { await tx.execute(sql`select set_config('app.user_id', ${leaver}, true)`); await tx.execute(sql`select public.account_delete('DELETE')`); });

    for (const [table, id] of answered) expect((await one(table, id)).email).toMatch(/^deleted-.*@deleted\.invalid$/);
    for (const [table, id] of kept) expect((await one(table, id)).email).toBe(address(stayer));
    expect((await f.admin.query("select email from platform_invitations order by email")).rows).toEqual([{ email: address(stayer) }]);
    expect((await f.admin.query("select recipient_user_id from ministry_intake_notices")).rows).toEqual([{ recipient_user_id: stayer }]);
    expect((await f.admin.query("select author_id from community_live_comments where event_id = $1 order by seq", [event.event])).rows).toEqual([{ author_id: null }, { author_id: stayer }]);
    expect((await f.admin.query("select name, uploader_id, object_key from file_scans order by object_key")).rows).toEqual([
      { name: "", uploader_id: null, object_key: `k/${leaver}` }, { name: `${stayer} diary.txt`, uploader_id: stayer, object_key: `k/${stayer}` }]);
    // Nothing of the leaver's address is left in any of these tables.
    const left = await f.admin.query(`select 1 from workspace_invitations where email = $1 union all select 1 from campaign_draft_invitations where email = $1 union all select 1 from platform_invitations where email = $1`, [address(leaver)]);
    expect(left.rows).toEqual([]);
  });
});
