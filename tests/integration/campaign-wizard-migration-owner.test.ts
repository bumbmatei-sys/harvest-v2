import { randomBytes, randomUUID } from "node:crypto";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { expect, it } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

// The migration runs as a real restricted owner (no superuser, no BYPASSRLS), on a fresh database and on one populated before 0092.
it.each(["fresh", "populated 0088"])("installs the wizard tables as the restricted owner and keeps existing campaigns: %s", async (scenario) => {
  const directory = await mkdtemp(join(tmpdir(), "harvest-cw-owner-"));
  const server = createServer();
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const embedded = new EmbeddedPostgres({ databaseDir: join(directory, "data"), port, user: "postgres", password: randomBytes(24).toString("hex"),
    persistent: false, autoRehydrateSymlinks: true, onLog: () => {}, onError: () => {} });
  const root = embedded.getPgClient("postgres", "127.0.0.1");
  let admin: Client | undefined, owner: Client | undefined;
  try {
    await embedded.initialise(); await embedded.start(); await root.connect();
    await root.query("create role harvest_app nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls");
    await root.query("create role cw_migration_owner nologin nosuperuser nocreatedb nocreaterole noinherit nobypassrls");
    await root.query("create database harvest_test_cw_owner owner cw_migration_owner");
    admin = embedded.getPgClient("harvest_test_cw_owner", "127.0.0.1"); await admin.connect();
    owner = embedded.getPgClient("harvest_test_cw_owner", "127.0.0.1"); await owner.connect();
    await owner.query("set role cw_migration_owner");
    const db = drizzle(owner);
    const tenant = randomUUID(), campaign = randomUUID();
    if (scenario === "populated 0088") {
      const folder = join(directory, "through-0088");
      await cp("drizzle", folder, { recursive: true });
      await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter(({ idx }) => idx <= 88) }));
      await migrate(db, { migrationsFolder: folder });
      await admin.query("insert into users (id,name,email) values ('owner-1','o','o@example.invalid')");
      await admin.query("insert into workspaces (tenant_id,name,created_by) values ($1,'Synthetic upgrade','owner-1')", [tenant]);
      await admin.query("insert into workspace_members (tenant_id,user_id,role_id) values ($1,'owner-1','owner')", [tenant]);
      await admin.query(`insert into campaigns (tenant_id,id,owner_user_id,type,name,idempotency_key,fingerprint) values ($1,$2,'owner-1','conference','Existing','e',$3)`, [tenant, campaign, "b".repeat(64)]);
      await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter(({ idx }) => idx < 247) }));
      await migrate(db, { migrationsFolder: folder });
      const { rows: [draft] } = await admin.query(`insert into campaign_drafts
        (tenant_id,created_by,client_key,status,type,name,departments,budget,outreach,campaign_id,finished_at)
        values ($1,'owner-1','upgrade','finished','conference','Existing','{volunteers,counseling}','{}','{}',$2,now()) returning id`, [tenant, campaign]);
      await admin.query(`insert into campaign_draft_assignments(tenant_id,draft_id,user_id,department,role)
        values ($1,$2,'owner-1','volunteers','leader')`, [tenant, draft.id]);
    }
    await migrate(db, { migrationsFolder: "drizzle" });
    await migrate(db, { migrationsFolder: "drizzle" });
    expect((await owner.query("select count(*)::int as count from drizzle.__drizzle_migrations")).rows[0].count).toBe(journal.entries.length);
    expect((await admin.query(`select relname, relrowsecurity, relforcerowsecurity, pg_get_userbyid(relowner) as owner from pg_class
      where relname in ('campaign_drafts','campaign_draft_assignments') order by relname`)).rows).toEqual([
      { relname: "campaign_draft_assignments", relrowsecurity: true, relforcerowsecurity: true, owner: "cw_migration_owner" },
      { relname: "campaign_drafts", relrowsecurity: true, relforcerowsecurity: true, owner: "cw_migration_owner" },
    ]);
    expect((await admin.query(`select proname from pg_proc
      where prosecdef and pronamespace='public'::regnamespace and prosrc ilike '%campaign_draft%' order by proname`)).rows)
        // campaign_invitation_preview (0425) is reviewed: it reads one invitation by its token, for the signed-in account it was sent to.
        // signup_allowed (0398) is reviewed: it reads whether one address has an open project-team invitation and returns yes or no.
      .toEqual([{ proname: "campaign_invitation_accept" }, { proname: "campaign_invitation_preview" }, { proname: "campaign_list_progress" }, { proname: "campaign_team_sync" }, { proname: "signup_allowed" }]);
    for (const table of ["campaign_drafts", "campaign_draft_assignments"]) {
      const { rows } = await admin.query("select privilege_type from information_schema.role_table_grants where grantee='harvest_app' and table_name=$1 order by privilege_type", [table]);
      expect(rows.map(({ privilege_type }) => privilege_type)).toEqual(table === "campaign_drafts" ? ["INSERT", "SELECT"] : ["DELETE", "INSERT", "SELECT"]);
    }
    if (scenario === "populated 0088") {
      expect((await admin.query("select status, name from campaigns where id=$1", [campaign])).rows).toEqual([{ status: "draft", name: "Existing" }]);
      // 0325: an existing campaign gets no tool list, so it keeps showing everything.
      expect((await admin.query("select tools from campaigns where id=$1", [campaign])).rows).toEqual([{ tools: null }]);
      expect((await admin.query(`select r.department,v.user_id,v.leader from volunteer_roles r left join volunteers v
        on v.tenant_id=r.tenant_id and v.role_id=r.id where r.campaign_id=$1 order by r.department`, [campaign])).rows).toEqual([
        { department: "counseling", user_id: null, leader: null }, { department: "volunteers", user_id: "owner-1", leader: true },
      ]);
      // The runtime role, as an owner: reads its campaign, starts a draft, activates through the status policy only.
      await admin.query("set role harvest_app");
      try {
        await admin.query("begin");
        await admin.query("select set_config('app.tenant_id',$1,true), set_config('app.user_id','owner-1',true)", [tenant]);
        await admin.query("select set_config('app.campaign_list_progress', $1, true)", [randomUUID()]);
        const before = (await admin.query("select current_setting('app.campaign_list_progress') as scope")).rows[0];
        expect((await admin.query("select * from public.campaign_list_progress($1, array[$2::uuid], false)", [tenant, campaign])).rows)
          .toEqual([{ id: campaign, done: 0 }]);
        expect((await admin.query("select current_setting('app.campaign_list_progress') as scope")).rows[0]).toEqual(before);
        const created = await admin.query(`insert into campaign_drafts (tenant_id,created_by,client_key,budget,outreach) values ($1,'owner-1','k','{}','{}') returning id`, [tenant]);
        expect(created.rows).toHaveLength(1);
        expect((await admin.query("update campaigns set status='active', updated_at=now() where id=$1 returning status", [campaign])).rows).toEqual([{ status: "active" }]);
        await expect(admin.query("update campaigns set name='x' where id=$1", [campaign])).rejects.toMatchObject({ code: "42501" });
        await admin.query("rollback");
      } finally { await admin.query("rollback").catch(() => {}); await admin.query("reset role"); }
    }
  } finally {
    await owner?.end(); await admin?.end(); await root.end(); await embedded.stop();
    await rm(directory, { recursive: true, force: true });
  }
});
