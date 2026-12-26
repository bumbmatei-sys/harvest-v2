import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { checkRetentionRules, runRetentionRules, runRetentionWorker } from "../../src/server/retention-jobs";
import { mergeContacts } from "../../src/server/crm-merge";
import { createNote } from "../../src/server/crm-tasks";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

let f: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const actor = "retention-test-owner";
const rule = (name: string) => f.workerPool.query("select public.retention_run_rule($1) as result", [name]).then(r => r.rows[0].result);
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values({ id: actor, name: "Synthetic owner", email: "retention-owner@example.invalid" });
  tenant = (await createWorkspace(f.db, actor, "Synthetic ministry")).tenantId;
}, 120_000);
afterAll(async () => { await f?.close(); });

it("does not open a connection or send anything while switched off", async () => {
  const open = vi.fn();
  const output = { log: vi.fn(), error: vi.fn() };
  const send = vi.fn();
  for (const mode of ["run", "check"]) {
    await expect(runRetentionWorker(mode, { NODE_ENV: "production" }, open, output, send)).resolves.toBe(0);
    await expect(runRetentionWorker(mode, { NODE_ENV: "test", RETENTION_JOBS_ENABLED: "0" }, open, output, send)).resolves.toBe(0);
  }
  expect(open).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it("runs and records all the existing retention lanes through the restricted worker", async () => {
  await expect(f.pool.query("select public.retention_run_rule('audit_logs')")).rejects.toMatchObject({ code: "42501" });
  await expect(f.workerPool.query("select * from public.retention_rule_runs")).rejects.toMatchObject({ code: "42501" });
  const outcomes = await runRetentionRules(f.workerPool);
  const { rows: registered } = await f.admin.query<{ rule: string }>("select rule from public.retention_rule_status order by rule");
  const ruleNames = registered.map(row => row.rule);
  expect(outcomes.map(outcome => outcome.rule).sort()).toEqual(ruleNames);
  expect(outcomes.filter(r => r.errorCode)).toEqual([]);
  const { rows } = await f.admin.query("select rule, duration_ms, deleted, anonymised, error_code from public.retention_rule_runs");
  expect(rows.map(row => row.rule).sort()).toEqual(ruleNames);
  expect(rows).toContainEqual({ rule: "event_checkin_actions", duration_ms: expect.any(Number), deleted: 0, anonymised: 0, error_code: null });
  expect(rows).toContainEqual({ rule: "connect_tombstones", duration_ms: expect.any(Number), deleted: 0, anonymised: 0, error_code: null });
  expect((await checkRetentionRules(f.workerPool)).healthy).toBe(true);
  const { rows: suppressed } = await f.pool.query("select public.connect_suppress_small(n) as shown from generate_series(1,5) as n");
  expect(suppressed.map(r => r.shown)).toEqual([null, null, null, null, 5]);
});

it("deletes expired audit and run-log rows, leaving younger rows untouched", async () => {
  const old = randomUUID(), fresh = randomUUID();
  for (const table of ["audit_logs", "platform_staff_audit"]) {
    await f.admin.query(`insert into public.${table}(id, actor_id, action, created_at) values
      ($1,$3,'retention.synthetic',now()-interval '13 months'),($2,$3,'retention.synthetic',now()-interval '11 months')`, [old, fresh, actor]);
  }
  await expect(f.admin.query("delete from public.audit_logs where id=$1", [old])).rejects.toThrow("append-only");
  expect(await rule("audit_logs")).toMatchObject({ deleted: 2, errorCode: null });
  for (const table of ["audit_logs", "platform_staff_audit"]) {
    const { rows } = await f.admin.query(`select id from public.${table} where id in ($1,$2)`, [old, fresh]);
    expect(rows).toEqual([{ id: fresh }]);
  }
  await f.admin.query(`insert into public.retention_rule_runs(id,rule,finished_at,duration_ms,deleted,anonymised,flagged)
    values ($1,'audit_logs',now()-interval '91 days',0,0,0,0),($2,'audit_logs',now()-interval '89 days',0,0,0,0)`, [old, fresh]);
  expect(await rule("retention_run_logs")).toMatchObject({ deleted: 1, errorCode: null });
  expect((await f.admin.query("select id from public.retention_rule_runs where id in ($1,$2)", [old, fresh])).rows).toEqual([{ id: fresh }]);
});

it("keeps gift, payment and consent audit rows for 10 years and all others for 12 months", async () => {
  // Founder decision 28 Nov 2026.
  const ages = { m11: "11 months", m13: "13 months", y11: "11 years" } as const;
  const actions = { gift: "giving.gift.confirm", payment: "ministry.payments.connect", consent: "contact.consent_record",
    other: "crm.view_create", nearMiss: "contact.consent_record_extra" } as const;
  const kept10y = new Set(["gift", "payment", "consent"]);
  for (const table of ["audit_logs", "platform_staff_audit"]) {
    const seeded: { id: string; expectKept: boolean }[] = [];
    for (const [kind, action] of Object.entries(actions)) {
      for (const [age, interval] of Object.entries(ages)) {
        const id = randomUUID();
        await f.admin.query(`insert into public.${table}(id, actor_id, action, created_at) values ($1,$2,$3,now()-$4::interval)`, [id, actor, action, interval]);
        seeded.push({ id, expectKept: age === "m11" || (age === "m13" && kept10y.has(kind)) });
      }
    }
    await rule("audit_logs");
    const { rows } = await f.admin.query(`select id from public.${table} where id = any($1)`, [seeded.map(row => row.id)]);
    expect(rows.map(row => row.id).sort()).toEqual(seeded.filter(row => row.expectKept).map(row => row.id).sort());
  }
});

it("flags and clears inactive contacts, verified or not, without deleting their records", async () => {
  // Founder decision 1 Dec 2026 widened the 24-month review from Connect-verified contacts to every live CRM contact (0175).
  const inactive = randomUUID(), active = randomUUID(), unverified = randomUUID();
  await f.admin.query(`insert into contacts(tenant_id,id,name,updated_at) values
    ($1,$2,'Synthetic inactive',now()-interval '25 months'),($1,$3,'Synthetic active',now()-interval '25 months'),
    ($1,$4,'Synthetic unverified',now()-interval '25 months')`, [tenant, inactive, active, unverified]);
  await f.admin.query(`update retention_contact_reviews set verified_at=now()-interval '25 months'
    where tenant_id=$1 and contact_id in ($2,$3)`, [tenant, inactive, active]);
  await createNote(f.db, actor, tenant, { body: "Synthetic activity", target: "person", targetId: active });
  expect(await rule("verified_contact_review")).toMatchObject({ deleted: 0, flagged: 2, errorCode: null });
  expect((await f.admin.query("select contact_id from retention_contact_reviews where review_due order by contact_id")).rows)
    .toEqual([inactive, unverified].sort().map(contact_id => ({ contact_id })));
  await f.admin.query("update contacts set updated_at=now() where (tenant_id,id)=($1,$2)", [tenant, inactive]);
  expect(await rule("verified_contact_review")).toMatchObject({ deleted: 0, flagged: 0, errorCode: null });
  expect((await f.admin.query("select contact_id from retention_contact_reviews where review_due")).rows).toEqual([{ contact_id: unverified }]);
  expect((await f.admin.query("select id from contacts where tenant_id=$1", [tenant])).rows).toHaveLength(3);
  await mergeContacts(f.db, actor, tenant, unverified, { sourceId: inactive, sourceVersion: 1, targetVersion: 1 });
  const tracked = (await f.admin.query("select contact_id from retention_contact_reviews order by contact_id")).rows.map(row => row.contact_id);
  expect(tracked).toEqual([active, unverified].sort());
});

it("moves a review marker on merge with its own narrow flag and leaves the retention flag alone", async () => {
  const source = randomUUID(), target = randomUUID();
  await f.admin.query("insert into contacts(tenant_id,id,name) values ($1,$2,'Synthetic source'),($1,$3,'Synthetic target')", [tenant, source, target]);
  // Every live contact already has a review row (0175); mark the source as verified so the move has something to carry.
  await f.admin.query("update retention_contact_reviews set verified_at=now() where (tenant_id,contact_id)=($1,$2)", [tenant, source]);
  const client = await f.admin.connect();
  try {
    for (const caller of ["", "on"]) {
      await client.query("begin");
      await client.query(`set local role ${f.migrationOwner}`);
      await client.query("select set_config('app.retention_jobs', $1, true)", [caller]);
      await client.query("select public.retention_move_verified_contact($1,$2,$3)", [tenant, target, source]);
      // The restricted owner really moved the marker through the narrow policy (a missing policy would silently copy nothing):
      // the target's own row (0175) had no verification date until the move carried the source's.
      await client.query("select set_config('app.retention_contact_move', 'on', true)");
      expect((await client.query("select verified_at from retention_contact_reviews where tenant_id = $1 and contact_id = $2 and verified_at is not null", [tenant, target])).rows).toHaveLength(1);
      await client.query("select set_config('app.retention_contact_move', '', true)");
      // The caller's retention flag is unchanged and the move flag is closed again.
      expect((await client.query("select current_setting('app.retention_jobs', true) as jobs, current_setting('app.retention_contact_move', true) as move")).rows[0])
        .toEqual({ jobs: caller, move: "" });
      await client.query("rollback");
    }
  } finally { client.release(); }
  await f.admin.query("select public.retention_move_verified_contact($1,$2,$3)", [tenant, target, source]);
  expect((await f.admin.query("select contact_id from retention_contact_reviews where contact_id = any($1) order by contact_id", [[source, target]])).rows.map(r => r.contact_id))
    .toEqual([source, target].sort());
  expect((await f.admin.query("select pg_get_functiondef('public.retention_move_verified_contact(uuid,uuid,uuid)'::regprocedure) as d")).rows[0].d).not.toContain("app.retention_jobs");
});

it("raises one alert per failure or staleness incident and re-arms after success", async () => {
  const send = vi.fn().mockResolvedValue(undefined);
  await runRetentionRules(f.workerPool);
  await f.admin.query("update retention_rule_status set last_run_at=now()-interval '49 hours' where rule='audit_logs'");
  const inject = async () => {
    await f.admin.query(`create function public.retention_test_failure() returns trigger language plpgsql as $$ begin raise exception 'synthetic'; end $$;
      create trigger retention_test_failure before delete on public.audit_logs for each row execute function public.retention_test_failure()`);
    await f.admin.query("insert into audit_logs(actor_id,action,created_at) values ($1,'retention.synthetic',now()-interval '13 months')", [actor]);
  };
  const clear = () => f.admin.query("drop trigger retention_test_failure on audit_logs; drop function retention_test_failure()");
  await checkRetentionRules(f.workerPool, send);
  expect(send).toHaveBeenCalledExactlyOnceWith({ rule: "audit_logs", reason: "stale", errorCode: null });
  await rule("audit_logs");
  for (let incident = 0; incident < 2; incident++) {
    await inject();
    expect(await rule("audit_logs")).toMatchObject({ errorCode: "database_error" });
    await Promise.all([checkRetentionRules(f.workerPool, send), checkRetentionRules(f.workerPool, send)]);
    expect(send).toHaveBeenCalledTimes(incident + 2);
    expect(send).toHaveBeenLastCalledWith({ rule: "audit_logs", reason: "failed", errorCode: "database_error" });
    await clear();
    expect(await rule("audit_logs")).toMatchObject({ errorCode: null });
  }
});

it("removes closed reports of every kind 180 days after they are dealt with, and no open or younger one", async () => {
  // Synthetic rows without their parents: the rule looks only at the report itself.
  const reports = [
    ["community_reports", "tenant_id, community_id, reporter_id, target_type, target_id, reason", "gen_random_uuid(), gen_random_uuid(), null, 'post', 'x', 'spam'", "decided_at"],
    ["community_harvest_reports", "tenant_id, community_id, target_type, target_id, reason", "gen_random_uuid(), gen_random_uuid(), 'post', gen_random_uuid(), 'spam'", "resolved_at"],
    ["discover_reports", "tenant_id, resource_type, resource_id, reporter_id, reason", "gen_random_uuid(), 'course', gen_random_uuid(), 'x', 'spam'", "resolved_at"],
    ["giving_reports", "tenant_id, page, ref, reason", "gen_random_uuid(), 'bio', 'x', 'scam'", "resolved_at"],
    ["church_listing_reports", "tenant_id, reporter_id, kind, detail", "gen_random_uuid(), 'x', 'closed', ''", "resolved_at"],
  ] as const;
  const client = await f.admin.connect();
  try {
    await client.query("set session_replication_role = replica");
    for (const [table, columns, values, dealt] of reports) {
      const state = table === "church_listing_reports" ? [] : ["status"], closed = table === "community_reports" ? "dismissed" : "reviewed";
      for (const age of ["181 days", "179 days", null]) await client.query(`insert into ${table} (id, ${[columns, ...state, dealt].join(", ")})
        values (gen_random_uuid(), ${[values, ...state.map(() => `'${age ? closed : "open"}'`), age ? `now() - interval '${age}'` : "null"].join(", ")})`);
    }
  } finally { await client.query("set session_replication_role = origin"); client.release(); }
  for (const [table] of reports) {
    expect(await rule(table), table).toMatchObject({ deleted: 1, errorCode: null });
    expect((await f.admin.query(`select count(*)::int as left from ${table}`)).rows[0].left, table).toBe(2);
  }
});
