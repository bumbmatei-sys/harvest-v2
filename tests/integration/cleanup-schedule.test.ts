import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { checkCleanup, cleanupTasks, runCleanup, type CleanupStorage } from "../../src/server/cleanup/run";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));

let fixture: Awaited<ReturnType<typeof testDatabase>>;
let tenant: string;
const owner = "cleanup-owner";
const erased: string[] = [];
let broken = "";
const storage: CleanupStorage = {
  async deleteObject(key) { if (key === broken) throw new Error("storage down"); erased.push(key); },
  async abortMultipart() {},
};
const lines: string[] = [];
const run = () => runCleanup({ pool: fixture.workerPool, storage: () => storage, log: { error: (line: string) => { lines.push(line); } } });
const count = async (table: string, where = "true") => (await fixture.admin.query(`select count(*)::int as n from public.${table} where ${where}`)).rows[0].n as number;
const file = async (status: string, age: number) => (await fixture.admin.query(
  `insert into public.files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility, created_at)
   select n, $1::uuid, $2, 'workspaces/' || $1 || '/files/' || n, 'f', 'image/png', 1, repeat('a', 64), $3, 'private', now() - make_interval(days => $4)
   from gen_random_uuid() as n returning id, key`,
  [tenant, owner, status, age])).rows[0] as { id: string; key: string };

beforeAll(async () => {
  fixture = await testDatabase({ migrationOwner: true });
  await fixture.db.insert(users).values({ id: owner, name: "Fixture", email: "cleanup@example.test", emailVerified: true });
  ({ tenantId: tenant } = await createWorkspace(fixture.db, owner, "Clean-up fixture"));
});
afterAll(async () => { await fixture?.close(); });

it("runs every task as the worker under FORCE RLS, and nothing fails on an empty ministry", async () => {
  const result = await run();
  expect(result).toEqual({ failed: [], alerts: [] });
  expect(await count("cleanup_task_status", "last_success_at is not null")).toBe(cleanupTasks.length);
  expect(await count("workspaces", `tenant_id = '${tenant}'`)).toBe(1);
  expect(cleanupTasks.some((task) => /ministry|workspace|closing/.test(task.name))).toBe(false);
});

it("removes what is past its time and keeps the rest", async () => {
  const q = (statement: string, values: unknown[] = []) => fixture.admin.query(statement, values);
  await q(`insert into public.otp_cooldowns (email, sent_at, issued_at) values ('old@example.test', now() - interval '2 days', array[now() - interval '2 days']),
    ('new@example.test', now(), array[now()])`);
  await q(`insert into public.rate_limits (id, key, count, last_request) values ('old', 'old', 1, 0), ('new', 'new', 1, (extract(epoch from now()) * 1000)::bigint)`);
  const stale = await file("pending", 3), fresh = await file("pending", 0), kept = await file("ready", 400), back = await file("quarantined", 1);
  await q("insert into public.cleanup_file_queue (tenant_id, file_id) values ($1, $2)", [tenant, back.id]);
  erased.length = 0;
  expect((await run()).failed).toEqual([]);
  expect(erased.toSorted()).toEqual([stale.key, back.key].toSorted());
  expect((await q("select id from public.files order by created_at")).rows.map((row) => row.id)).toEqual([kept.id, fresh.id]);
  expect((await q("select email from public.otp_cooldowns")).rows).toEqual([{ email: "new@example.test" }]);
  expect((await q("select id from public.rate_limits where id in ('old', 'new')")).rows).toEqual([{ id: "new" }]);
});

it("empties the content of a raw callback after 30 days, and nothing else may change it", async () => {
  const add = async (age: number) => (await fixture.admin.query(
    `insert into public.external_webhook_events (tenant_id, provider, connection_id, provider_event_id, resource_id, sequence, raw_body, body_hash, payload, occurred_at, created_at)
     values ($1, 'synthetic', 'c', gen_random_uuid()::text, 'r', 1, '{"name":"A person"}', repeat('a', 64), '{"name":"A person"}', now(), now() - make_interval(days => $2)) returning id`,
    [tenant, age])).rows[0].id as string;
  const old = await add(31), recent = await add(29);
  expect((await run()).failed).toEqual([]);
  const rows = (await fixture.admin.query("select id, raw_body, payload, body_hash from public.external_webhook_events")).rows;
  expect(rows.find((row) => row.id === old)).toMatchObject({ raw_body: "", payload: {}, body_hash: "a".repeat(64) });
  expect(rows.find((row) => row.id === recent)).toMatchObject({ raw_body: '{"name":"A person"}' });
  for (const statement of ["update public.external_webhook_events set raw_body = ''", "delete from public.external_webhook_events"]) {
    await expect(fixture.admin.query(statement)).rejects.toThrow("append-only");
  }
});

it("removes old Message me requests, unconfirmed sign-ups and imported cells, under each table's own guards", async () => {
  // Fixtures skip foreign keys and insert guards; the clean-up itself runs with all of them.
  const client = await fixture.admin.connect();
  const q = (statement: string, values: unknown[] = []) => client.query(statement, values);
  try {
    await q("set session_replication_role = replica");
    for (const age of [91, 1]) await q(`insert into public.bio_messages (tenant_id, id, page_id, contact_id, name, email, body, notice, status, request_hash, created_contact, created_at, expires_at)
      values ($1, gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 'n', 'a@example.test', $2, 'x', 'new', repeat('a', 64), false,
        now() - make_interval(days => $3), now() - make_interval(days => $3) + interval '90 days')`, [tenant, `m${age}`, age]);
    for (const age of [91, 1]) {
      const { rows: [{ id }] } = await q(`insert into public.crm_imports (tenant_id, id, entity, status, client_key, file_name, headers, mapping, on_match, row_count, created_by, created_at)
        values ($1, gen_random_uuid(), 'person', 'completed', gen_random_uuid(), 'f.csv', '["a"]', '["name"]', 'skip', 1, $2, now() - make_interval(days => $3)) returning id`, [tenant, owner, age]);
      await q(`insert into public.crm_import_rows (tenant_id, import_id, row_number, raw, match_keys, status) values ($1, $2, 1, '["A person"]', '{email:a@example.test}', 'done')`, [tenant, id]);
    }
  } finally {
    await q("set session_replication_role = origin");
    client.release();
  }
  expect((await run()).failed).toEqual([]);
  expect((await fixture.admin.query("select body from public.bio_messages")).rows).toEqual([{ body: "m1" }]);
  expect((await fixture.admin.query("select raw, match_keys from public.crm_import_rows order by jsonb_array_length(raw)")).rows)
    .toEqual([{ raw: [], match_keys: [] }, { raw: ["A person"], match_keys: ["email:a@example.test"] }]);
});

it("keeps going after a failure, raises one alert line, and clears it on the next good run", async () => {
  const stuck = await file("pending", 3);
  await fixture.admin.query("insert into public.rate_limits (id, key, count, last_request) values ('again', 'again', 1, 0)");
  broken = stuck.key; lines.length = 0;
  const result = await run();
  expect(result.failed).toEqual(["file_copies"]);
  expect(result.alerts).toEqual([{ task: "file_copies", reason: "failed" }]);
  expect(lines).toEqual([JSON.stringify({ event: "cleanup_alert", task: "file_copies", reason: "failed" })]);
  expect(await count("rate_limits", "id = 'again'")).toBe(0);
  expect(await count("files", `id = '${stuck.id}'`)).toBe(1);
  broken = "";
  expect(await run()).toEqual({ failed: [], alerts: [] });
  expect(await count("files", `id = '${stuck.id}'`)).toBe(0);
});

it("says so when a task has not run for two days, or release notes wait that long", async () => {
  await fixture.admin.query("update public.cleanup_task_status set last_success_at = now() - interval '49 hours' where task = 'chat'");
  await fixture.admin.query("update public.cleanup_task_status set last_success_at = now() - interval '47 hours' where task = 'ad_leads'");
  expect(await checkCleanup(fixture.workerPool, cleanupTasks, { error: () => {} })).toEqual([{ task: "chat", reason: "not_run" }]);
});

it("is the worker's alone", async () => {
  for (const statement of ["select public.cleanup_record('x', true)", "select * from public.cleanup_health('{}')", "select public.cleanup_sign_in_counters(1)",
    "select * from public.cleanup_file_take('{}')", "select * from public.cleanup_task_status"]) {
    await expect(fixture.pool.query(statement)).rejects.toMatchObject({ code: "42501" });
  }
});

// A change that brings one of these brings its place in the schedule with it.
it("has joined what other changes bring", async () => {
  const { rows: [row] } = await fixture.admin.query(`select to_regclass('public.request_repeats') is not null as keys,
    to_regprocedure('public.request_repeats_clear()') is not null as clear_keys`);
  if (row.keys) {
    expect(row.clear_keys).toBe(true);
    expect((await fixture.admin.query("select has_function_privilege('harvest_worker', 'public.request_repeats_clear()', 'execute') as ok")).rows[0].ok).toBe(true);
  }
});

/** Every limit the privacy text promises, with the task that keeps it. A new or changed line with no entry here fails. */
const promises: Record<string, string[]> = {
  "Sign-ups from a QR code or event that were never confirmed: at most 30 days.": ["connect_retention", "unconfirmed_signups", "rule:connect_responses"],
  "Answers to a ministry’s forms: 90 days.": ["rule:hosted_form_responses", "message_me"],
  "Contacts a ministry keeps: until it deletes them; flagged for review after 24 months without activity.": ["rule:verified_contact_review"],
  "Closed follow-up cases and most activity records: 12 months. Records of gifts, payments and consent: 10 years.": ["rule:closed_followup_cases", "rule:audit_logs"],
  "Newsletter delivery and click records: 90 days, then only totals.": ["newsletter_deliveries", "rule:newsletter_clicks", "rule:newsletter_automation_clicks"],
  "Declined community applications: 90 days. Deleted chat and direct messages: 30 days.": ["community_applications", "chat"],
  "Prayer requests sent during a live stream: 30 days after they are closed, at most 90 days after you send them; on the prayer wall, 180 days. Your own prayer list: until you delete it or your account.": ["rule:community_live_prayers"],
  "Messages to ministers and churches: 180 days after they are answered, or one year if nobody answers.": ["rule:inquiries"],
  "Reports, and direct messages kept as evidence of one: up to 180 days after the report is dealt with.": ["rule:community_reports", "rule:community_harvest_reports", "rule:discover_reports", "rule:giving_reports", "rule:church_listing_reports", "rule:minister_reports", "chat"],
};
/** Lines the clean-up cannot keep: what stays until the person deletes it, and backups, which the database host holds. */
const elsewhere = [/^Your account lasts until/, /^Backups: at most 30 days\.$/, /^\[Gap:/];

it("has a task for every limit in the privacy text", () => {
  const text = readFileSync("docs/legal/draft-texts.md", "utf8");
  const section = text.slice(text.indexOf("### How long we keep it"), text.indexOf("### Leaving and deleting"));
  const lines = section.split("\n").slice(1).map((line) => line.replace(/^- /, "").trim()).filter(Boolean)
    .filter((line) => !/^These are our limits|limits for other information:$/.test(line) && !elsewhere.some((skip) => skip.test(line)));
  expect(lines.toSorted()).toEqual(Object.keys(promises).toSorted());
  const names = new Set(cleanupTasks.map((task) => task.name));
  for (const tasks of Object.values(promises)) {
    expect(tasks.length).toBeGreaterThan(0);
    for (const task of tasks) expect(names).toContain(task);
  }
});

/** The retention table of the policy pack (gate 4): every row has its task, or says why the schedule cannot hold it. */
const policyRows: Record<string, string[]> = {
  "Unverified Connect responses": ["connect_retention", "rule:connect_responses"],
  "Erasure tombstones": ["rule:connect_tombstones"],
  "Hosted CRM form responses": ["rule:hosted_form_responses"],
  "Verified CRM contacts and consents (every CRM contact since 1 Dec)": ["rule:verified_contact_review"],
  "Follow-up cases": ["rule:closed_followup_cases"],
  "Newsletter delivery records": ["newsletter_deliveries", "rule:newsletter_deliveries"],
  "Newsletter click records": ["rule:newsletter_clicks", "rule:newsletter_automation_clicks"],
  // Kept while needed to stop sending to that address: nothing to remove.
  "Newsletter hard bounce and complaint blocks": [],
  "Community applications (declined, withdrawn)": ["community_applications", "rule:community_applications"],
  "Community chat and DMs (deleted items)": ["chat", "rule:community_channel_messages", "rule:community_direct_messages"],
  // Kept, shown as "Former member".
  "Community posts, replies and channel messages after leaving or account deletion; DMs after leaving": [],
  "Prayer requests": ["rule:community_live_prayers"],
  "Audit log rows": ["rule:audit_logs"],
  "Rights-request register": ["privacy_requests"],
  "Retention run log": ["rule:retention_run_logs"],
};

it("has a task for every row of the policy pack's retention table", () => {
  const text = readFileSync("docs/decisions/hc-02-policy-pack.md", "utf8");
  const table = text.slice(text.indexOf("| Data | Retention | Status | Where enforced |")).split("\n\n")[0];
  const rows = table.split("\n").slice(2).filter((line) => line.startsWith("|")).map((line) => line.split("|")[1].trim());
  expect(rows.toSorted()).toEqual(Object.keys(policyRows).toSorted());
  const names = new Set(cleanupTasks.map((task) => task.name));
  for (const task of Object.values(policyRows).flat()) expect(names).toContain(task);
});
