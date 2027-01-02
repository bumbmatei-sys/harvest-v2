import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { GET } from "../../src/app/api/f/[slug]/route";
import { POST } from "../../src/app/api/f/[slug]/submit/route";
import { fullState, serializeSourceRule, sourceRule } from "../../src/lib/crm-fields";
import { buildForm, type FormDefinition } from "../../src/lib/crm-forms";
import { mayContact } from "../../src/server/consent-gate";
import { createConnectLink, transitionConnectLink } from "../../src/server/connect-links";
import { createContact, eraseContact, getContact, listContacts } from "../../src/server/contacts";
import { exportAllCrmFormAnswerRows, exportCrmFormAnswers, getCrmFormAnswer, listCrmFormAnswers, listCrmFormResponses, purgeCrmFormResponses, transitionCrmForm } from "../../src/server/crm-form-publication";
import { createCrmForm, getCrmForm, saveCrmForm } from "../../src/server/crm-forms";
import { exportFormAnswers } from "../../src/server/ministry-exports";
import { exportCount, exportRecords } from "../../src/server/crm-export";
import { resolveListView } from "../../src/server/crm-list-view";
import { sourceOptions } from "../../src/server/crm-sources";
import { createView } from "../../src/server/crm-views";
import { createPipeline } from "../../src/server/crm-deals";
import { preview } from "../../src/lib/crm-form-answers";
import { mergeContacts } from "../../src/server/crm-merge";
import { message } from "../../src/i18n/messages";
import { openingMark } from "../../src/server/plan-intake";
import { saveBioDraft } from "../../src/server/link-in-bio";
import { emptyBioDefinition } from "../../src/lib/link-in-bio";
import { withTenant } from "../../src/server/tenancy";
import { testDatabase } from "../database";
import { noNetwork, seedPeople } from "./social-layer-fixture";

const openPrivateFileMock = vi.fn<() => Promise<ReadableStream<Uint8Array> | null>>(async () => null);
vi.mock("server-only", () => ({}));
vi.mock("../../src/db/client", () => ({ getDb: () => fixture.db }));
vi.mock("../../src/server/storage", () => ({ openPrivateFile: (...args: []) => openPrivateFileMock(...args) }));
let fixture: Awaited<ReturnType<typeof testDatabase>>;
let people: Awaited<ReturnType<typeof seedPeople>>;
let fetchSpy: ReturnType<typeof noNetwork>;
const legacy = { tenant: randomUUID(), form: randomUUID(), contact: randomUUID(), owner: "legacy-crm-form-owner" };
const origin = "http://localhost:3000";

beforeAll(async () => {
  fetchSpy = noNetwork();
  fixture = await testDatabase({ migrationOwner: true, beforeCrmFormsMigration: async db => {
    await db.query("insert into users(id,name,email) values($1,$1,$2)", [legacy.owner, `${legacy.owner}@example.test`]);
    await db.query("insert into workspaces(tenant_id,name,created_by) values($1,'Existing ministry',$2)", [legacy.tenant, legacy.owner]);
    await db.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'owner')", [legacy.tenant, legacy.owner]);
    await db.query("insert into forms(tenant_id,id,name,created_by) values($1,$2,'Draft before migration',$3)", [legacy.tenant, legacy.form, legacy.owner]);
    const earlier = buildForm(null, { type: "people" }, key => key, new Date().toISOString());
    await db.query("insert into form_versions(tenant_id,form_id,version,definition,created_by) values($1,$2,1,$3,$4)",
      [legacy.tenant, legacy.form, earlier, legacy.owner]);
  }, beforeCrmFormProvenanceMigration: async db => {
    await db.query("insert into contacts(tenant_id,id,name) values($1,$2,'Existing person')", [legacy.tenant, legacy.contact]);
    await db.query("insert into contact_source_events(tenant_id,contact_id,kind,outcome) values($1,$2,'manual','created')",
      [legacy.tenant, legacy.contact]);
  } });
  people = await seedPeople(fixture, "hosted-forms");
  vi.stubEnv("HARVEST_CRM_FORMS", "synthetic");
  vi.stubEnv("HARVEST_CRM_FORMS_TEST_KEY", "37".repeat(32));
  vi.stubEnv("DATABASE_URL", fixture.appURL);
  vi.stubEnv("BETTER_AUTH_URL", origin);
}, 90_000);
afterAll(async () => {
  try { expect(fetchSpy).not.toHaveBeenCalled(); } finally {
    fetchSpy?.mockRestore();
    vi.unstubAllEnvs();
    await fixture?.close();
  }
});

const ctx = (slug: string) => ({ params: Promise.resolve({ slug }) });
// Every request is a new visitor unless a test names one, so ordinary tests never share a rate-limit bucket.
let visitors = 0;
const fresh = () => `198.51.${(visitors >> 8) & 255}.${visitors++ & 255}`;
const get = (slug: string, visitor = fresh()) => GET(new Request(`${origin}/f/${slug}`, { headers: { "x-forwarded-for": visitor } }), ctx(slug));
const post = (slug: string, raw: string, requestOrigin = origin, mime = "application/json", visitor = fresh()) => POST(new Request(`${origin}/f/${slug}/submit`, {
  method: "POST", headers: { origin: requestOrigin, "content-type": mime, "x-forwarded-for": visitor }, body: raw,
}), ctx(slug));
async function publish(id: string, slug: string, revision: number, actor = people.admin, tenant = people.tenant) {
  return transitionCrmForm(fixture.db, actor, tenant, id, { action: "publish", slug, revision });
}
async function draft(change?: (definition: FormDefinition) => void, actor = people.admin, tenant = people.tenant) {
  const created = await createCrmForm(fixture.db, actor, tenant, { destination: { type: "people" } });
  const { definition } = await getCrmForm(fixture.db, actor, tenant, created.id);
  definition.blocks.unshift(
    { id: "fullname", type: "short", label: "Name", required: true, mapTo: "name" },
    { id: "email000", type: "email", label: "Email", required: false, mapTo: "email" },
    { id: "phone000", type: "phone", label: "Phone", required: false, mapTo: "phone" },
    { id: "company0", type: "short", label: "Organization", required: false, mapTo: "organization" },
    { id: "choice00", type: "choice", label: "Choice", required: false, options: ["A", "B"] },
  );
  definition.settings.spamCheck = false;
  definition.settings.ownerId = tenant === people.tenant ? people.member : null;
  definition.settings.labels = ["Visitor", "Registration"];
  change?.(definition);
  const saved = await saveCrmForm(fixture.db, actor, tenant, created.id, { definition, revision: 1 });
  return { id: created.id, definition, revision: saved.revision };
}
const answers = (email = "visitor@example.test") => ({ fullname: "Synthetic Person", email000: email, choice00: "A", consent0: "yes" });
async function body(slug: string, responseAnswers: Record<string, string> = answers()) {
  const response = await get(slug);
  expect(response.status).toBe(200);
  const { proof } = await response.json() as { proof: string };
  return { proof, answers: responseAnswers };
}

it("upgrades an existing draft as a restricted owner and scopes table and function privileges", async () => {
  expect(await getCrmForm(fixture.db, legacy.owner, legacy.tenant, legacy.form)).toMatchObject({ responseCount: 0, publication: null });
  expect(await getContact(fixture.db, legacy.owner, legacy.tenant, legacy.contact)).toMatchObject({
    sourceHistory: [{ kind: "manual", outcome: "created" }],
  });
  const { rows: [owner] } = await fixture.admin.query("select rolsuper, rolbypassrls from pg_roles where rolname=$1", [fixture.migrationOwner]);
  expect(owner).toEqual({ rolsuper: false, rolbypassrls: false });
  const { rows } = await fixture.admin.query(`select relname, relforcerowsecurity from pg_class
    where relname in ('crm_form_responses','crm_form_addresses','crm_form_publications','crm_form_quotas','crm_form_receipts','contact_form_sources')`);
  expect(rows).toHaveLength(6);
  expect(rows.every(row => row.relforcerowsecurity)).toBe(true);
  const { rows: procedures } = await fixture.admin.query(`select p.proname, p.prosecdef, p.proconfig,
      has_function_privilege('harvest_worker',p.oid,'execute') as worker,
      has_function_privilege('harvest_app',p.oid,'execute') as app,
      exists(select from aclexplode(p.proacl) acl where acl.grantee = 0 and acl.privilege_type = 'EXECUTE') as everyone
    from pg_proc p where proname in ('crm_form_public_form','crm_form_submit')`);
  expect(procedures).toHaveLength(2);
  for (const procedure of procedures) expect(procedure).toMatchObject({
    prosecdef: true, proconfig: ["search_path=pg_catalog, pg_temp"], worker: false, app: true, everyone: false,
  });
  await expect(fixture.pool.query("select * from public.crm_form_receipts")).rejects.toMatchObject({ code: "42501" });
});

it("refuses owner publication and retirement in production mode", async () => {
  const unpublished = await draft();
  const active = await draft();
  await publish(active.id, "production-mode-active", active.revision);
  const transitions = [
    { formId: unpublished.id, input: { action: "publish", slug: "production-mode-blocked", revision: unpublished.revision } },
    { formId: active.id, input: { action: "retire" } },
  ];
  for (const setting of ["NODE_ENV", "VERCEL_ENV", "HARVEST_ENV"]) {
    const prior = process.env[setting];
    process.env[setting] = "production";
    try {
      expect((await get("production-mode-active")).status).toBe(404);
      expect((await post("production-mode-active", "{}")).status).toBe(404);
      for (const { formId, input } of transitions) {
        await expect(transitionCrmForm(fixture.db, people.owner, people.tenant, formId, input)).rejects.toMatchObject({ status: 404 });
      }
    } finally {
      if (prior === undefined) delete process.env[setting];
      else process.env[setting] = prior;
    }
  }
  expect(await getCrmForm(fixture.db, people.owner, people.tenant, unpublished.id)).toMatchObject({ publication: null });
  expect(await getCrmForm(fixture.db, people.owner, people.tenant, active.id)).toMatchObject({ publication: { state: "published" } });
  const { rows } = await fixture.admin.query("select count(*)::int n from privacy_notice_versions where tenant_id=$1 and notice_key='crm-hosted-form-v1'", [people.tenant]);
  expect(rows[0].n).toBe(1);
});

it("publishes, freezes edits, keeps the slug, binds notice versions and audits retirement", async () => {
  const form = await draft(definition => { definition.title = "First published title"; });
  await expect(publish(form.id, "Admin", form.revision)).rejects.toMatchObject({ status: 400 });
  await expect(publish(form.id, "admin", form.revision)).rejects.toMatchObject({ status: 400 });
  await expect(publish(form.id, "bad--slug", form.revision)).rejects.toMatchObject({ status: 400 });
  await expect(transitionCrmForm(fixture.db, people.member, people.tenant, form.id, { action: "publish", slug: "member-publish", revision: form.revision })).rejects.toMatchObject({ status: 403 });

  const first = await publish(form.id, "publication-test", form.revision);
  expect(first).toMatchObject({ state: "published", slug: "publication-test" });
  await expect(publish(form.id, "renamed-test", form.revision)).rejects.toMatchObject({ status: 409, details: { reason: "immutable_slug" } });
  const other = await createCrmForm(fixture.db, people.outsider, people.other, { destination: { type: "people" } });
  const otherDraft = await getCrmForm(fixture.db, people.outsider, people.other, other.id);
  otherDraft.definition.blocks = form.definition.blocks;
  await saveCrmForm(fixture.db, people.outsider, people.other, other.id, { definition: otherDraft.definition, revision: 1 });
  await expect(transitionCrmForm(fixture.db, people.outsider, people.other, other.id, { action: "publish", slug: "publication-test", revision: 2 })).rejects.toMatchObject({ status: 409 });
  await expect(saveCrmForm(fixture.db, people.owner, people.tenant, form.id, {
    definition: { ...form.definition, settings: { ...form.definition.settings, ownerId: people.outsider } }, revision: form.revision,
  })).rejects.toMatchObject({ status: 400 });
  await expect(withTenant(fixture.db, people.owner, people.tenant, "crm:forms_manage", tx => tx.execute(
    sql`update form_versions set definition = definition || '{"title":"unsafe mutation"}'::jsonb where id = ${first?.versionId}`,
  ))).rejects.toThrow();

  const originalManifest = await (await get("publication-test")).json();
  const submitted = { proof: originalManifest.proof, answers: answers() };
  form.definition.title = "Second draft";
  form.definition.blocks.at(-1)!.text = "Synthetic form wording for the second revision.";
  const revision = await saveCrmForm(fixture.db, people.admin, people.tenant, form.id, { definition: form.definition, revision: form.revision });
  expect(await (await get("publication-test")).json()).toMatchObject({ title: "First published title", notice: originalManifest.notice });
  expect((await fixture.admin.query("select count(*)::int n from form_versions where tenant_id=$1 and form_id=$2", [people.tenant, form.id])).rows[0].n).toBe(2);
  const next = await publish(form.id, "publication-test", revision.revision);
  expect(next?.versionId).not.toBe(first?.versionId);
  expect(await (await get("publication-test")).json()).toMatchObject({
    title: "Second draft", notice: { body: "Synthetic form wording for the second revision.", purpose: "form_response_processing" },
  });
  expect((await post("publication-test", JSON.stringify(submitted))).status).toBe(404);
  await transitionCrmForm(fixture.db, people.owner, people.tenant, form.id, { action: "retire" });
  expect((await get("publication-test")).status).toBe(404);
  expect((await fixture.admin.query("select action from audit_logs where tenant_id=$1 and target_id=$2 and action in ('crm.form.publish','crm.form.retire') order by created_at",
    [people.tenant, form.id])).rows.map(row => row.action)).toEqual(["crm.form.publish", "crm.form.publish", "crm.form.retire"]);
});

it("uses the same neutral 404 for every unavailable public form before inspecting the body", async () => {
  const form = await draft();
  const baseline = await (await get("missing-form")).text();
  const unavailable = async (slug: string) => {
    const read = await get(slug);
    const write = await post(slug, "{{", "https://wrong.example.test");
    expect([read.status, write.status]).toEqual([404, 404]);
    expect(await read.text()).toBe(baseline);
    expect(await write.text()).toBe(baseline);
    expect(write.headers.get("cache-control")).toBe("no-store");
  };
  for (const slug of ["missing-form", "draft-form", "Uppercase", "admin"]) await unavailable(slug);
  await publish(form.id, "archived-form", form.revision);
  await fixture.admin.query("update forms set archived_at=now() where tenant_id=$1 and id=$2", [people.tenant, form.id]);
  await unavailable("archived-form");
  const retired = await draft();
  await publish(retired.id, "retired-form", retired.revision);
  await transitionCrmForm(fixture.db, people.owner, people.tenant, retired.id, { action: "retire" });
  await unavailable("retired-form");
  const disabled = await draft();
  await publish(disabled.id, "disabled-form", disabled.revision);
  const prior = process.env.HARVEST_CRM_FORMS;
  process.env.HARVEST_CRM_FORMS = "off";
  try { await unavailable("disabled-form"); } finally { process.env.HARVEST_CRM_FORMS = prior; }
});

async function campaign(tenantId: string, ownerId: string, title: string) {
  const id = randomUUID();
  await fixture.admin.query(`insert into campaigns(tenant_id,id,owner_user_id,type,status,name,idempotency_key,fingerprint)
    values($1,$2::uuid,$3,'local_outreach','active',$4,$2::uuid::text,repeat('a',64))`, [tenantId, id, ownerId, title]);
  const draftLink = await createConnectLink(fixture.db, ownerId, tenantId, id, {});
  const { link } = await transitionConnectLink(fixture.db, ownerId, tenantId, id, draftLink.id, { action: "publish" });
  return { id, link };
}

// U01-01 lock audit: under FORCE row security a FOR SHARE that no UPDATE policy covers silently locks nothing, so a submit could pass a retire or
// archive that is committing. Holding each row in another session proves the submit waits for it. (Retiring a form goes through its address row.)
it("makes a public submit wait for locks held on the form address, campaign and QR link rows", async () => {
  const form = await draft();
  await publish(form.id, "locked-form", form.revision);
  const local = await campaign(people.tenant, people.owner, "Locked campaign");
  for (const [table, column, id] of [["crm_form_addresses", "form_id", form.id], ["campaigns", "id", local.id], ["campaign_response_links", "id", local.link.id]]) {
    const request = await body("locked-form", answers(`${table}@example.test`));
    await fixture.admin.query("begin");
    let waiting: Promise<Response>;
    try {
      await fixture.admin.query(`select 1 from ${table} where ${column} = $1 for update`, [id]);
      waiting = post("locked-form", JSON.stringify({ ...request, campaign: local.id, qr: local.link.publicCode }));
      const early = await Promise.race([waiting.then(() => "finished"), new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 1_500))]);
      expect(early, table).toBe("waiting");
    } finally { await fixture.admin.query("commit"); }
    expect((await waiting).status, table).toBe(200);
  }
});

it("accepts an account-less response once, scopes provenance, and exposes a paginated manager count", async () => {
  const form = await draft(definition => { definition.destination = { type: "organizations" }; });
  const publication = await publish(form.id, "organization-form", form.revision);
  const local = await campaign(people.tenant, people.owner, "Local campaign");
  const foreign = await campaign(people.other, people.outsider, "Foreign campaign");
  const otherLocal = await campaign(people.tenant, people.owner, "Other local campaign");
  const withOrganization = { ...answers(), company0: "Synthetic Organization" };
  const request = await body("organization-form", withOrganization);
  const send = (data: object) => post("organization-form", JSON.stringify({ ...request, ...data }));
  for (const data of [{ campaign: foreign.id }, { qr: foreign.link.publicCode }, { campaign: otherLocal.id, qr: local.link.publicCode }]) {
    expect((await send(data)).status).toBe(400);
  }
  const original = { campaign: local.id, qr: local.link.publicCode };
  const accountsBefore = (await fixture.admin.query("select count(*)::int n from users")).rows[0].n;
  const outboxBefore = (await fixture.admin.query("select count(*)::int n from outbox_events")).rows[0].n;
  const accepted = await send(original);
  expect(accepted.status).toBe(200);
  expect(await accepted.json()).toEqual({ accepted: true });
  const sources = () => fixture.admin.query(`select s.kind, s.outcome, a.slug, r.form_id, r.campaign_id, r.qr_link_id
    from contact_source_events s join crm_form_responses r on (r.tenant_id,r.id)=(s.tenant_id,s.crm_form_response_id)
    join crm_form_addresses a on (a.tenant_id,a.form_id)=(r.tenant_id,r.form_id) where r.form_id=$1
    order by s.occurred_at`, [form.id]);
  const firstSource = { kind: "form", outcome: "created", slug: "organization-form", form_id: form.id,
    campaign_id: local.id, qr_link_id: local.link.id };
  expect((await sources()).rows).toEqual([firstSource]);
  expect((await send(original)).status).toBe(200);
  expect((await sources()).rows).toEqual([firstSource]);
  expect((await send({ ...original, answers: { ...withOrganization, choice00: "B" } })).status).toBe(409);

  const second = await body("organization-form", { ...withOrganization, fullname: "Unverified overwrite" });
  expect((await send({ ...second, campaign: local.id })).status).toBe(200);
  expect((await sources()).rows).toEqual([firstSource, { ...firstSource, outcome: "updated", qr_link_id: null }]);
  const page = await listCrmFormResponses(fixture.db, people.owner, people.tenant, form.id, { limit: 1 });
  expect(page).toMatchObject({ count: 2, nextCursor: expect.any(String), responses: [{
    versionId: publication?.versionId, ownerId: people.member, labels: ["Registration", "Visitor"], campaignId: local.id,
    createdContact: false, answers: second.answers, consentBlockId: "consent0", noticeVersionId: expect.any(String),
  }] });
  const older = await listCrmFormResponses(fixture.db, people.admin, people.tenant, form.id, { limit: 1, cursor: page.nextCursor });
  expect(older).toMatchObject({ count: 2, nextCursor: null, responses: [{
    contactId: expect.any(String), companyId: expect.any(String), qrLinkId: local.link.id, createdContact: true,
  }] });
  const [saved] = (await fixture.admin.query("select * from crm_form_responses where form_id=$1 order by submitted_at", [form.id])).rows;
  expect((await fixture.admin.query("select name,form_owner_id,form_labels from contacts where tenant_id=$1 and id=$2",
    [people.tenant, saved.contact_id])).rows[0]).toEqual({ name: "Synthetic Person", form_owner_id: people.member, form_labels: ["Registration", "Visitor"] });
  expect((await fixture.admin.query("select count(*)::int n from contact_company_links where tenant_id=$1 and contact_id=$2",
    [people.tenant, saved.contact_id])).rows[0].n).toBe(1);
  expect((await fixture.admin.query("select count(*)::int n from contact_consents where tenant_id=$1 and contact_id=$2",
    [people.tenant, saved.contact_id])).rows[0].n).toBe(0);
  for (const purpose of ["newsletter", "outreach_follow_up", "form_follow_up", "account_communications"] as const) {
    const result = await withTenant(fixture.db, people.owner, people.tenant, "crm:forms_manage",
      (tx, tenant) => mayContact(tx, tenant, saved.contact_id, purpose, "email"));
    expect(result.allowed).toBe(false);
  }
  expect((await fixture.admin.query("select count(*)::int n from users")).rows[0].n).toBe(accountsBefore);
  expect((await fixture.admin.query("select count(*)::int n from outbox_events")).rows[0].n).toBe(outboxBefore);
  expect((await fixture.admin.query("select count(*)::int n from audit_logs where action='crm.form.submit' and actor_id is null and target_id=$1",
    [form.id])).rows[0].n).toBe(2);
  expect(await getCrmForm(fixture.db, people.admin, people.tenant, form.id)).toMatchObject({ responseCount: 2 });
  for (const user of [people.member, people.viewer, people.outsider]) {
    await expect(getCrmForm(fixture.db, user, people.tenant, form.id)).rejects.toMatchObject({ status: 403 });
    await expect(listCrmFormResponses(fixture.db, user, people.tenant, form.id, {})).rejects.toMatchObject({ status: 403 });
  }
  await expect(getCrmForm(fixture.db, people.outsider, people.other, form.id)).rejects.toMatchObject({ status: 404 });
  await expect(listCrmFormResponses(fixture.db, people.outsider, people.other, form.id, {})).rejects.toMatchObject({ status: 404 });
  await withTenant(fixture.db, people.outsider, people.other, "crm:forms_manage", async tx => {
    expect((await tx.execute(sql`select id from crm_form_responses where tenant_id = ${people.tenant}`)).rows).toEqual([]);
    expect((await tx.execute(sql`select current_setting('app.crm_forms_tenant', true) as scope
      from (select public.crm_form_public_form('organization-form','peek',null)) as resolved`)).rows).toEqual([{ scope: "" }]);
  });
  expect((await fixture.pool.query("select * from crm_form_responses")).rows).toEqual([]);
});

it("shows the answers to whoever may manage forms, and writes them to a file that is safe to open", async () => {
  const form = await draft(definition => { definition.title = "Answers screen"; });
  await publish(form.id, "answers-screen", form.revision);
  expect((await post("answers-screen", JSON.stringify(await body("answers-screen", { ...answers("answers@example.test"), company0: "=1+1" })))).status).toBeLessThan(300);

  const list = await listCrmFormAnswers(fixture.db, people.admin, people.tenant, form.id);
  expect(list).toMatchObject({ title: "Answers screen", count: 1, nextCursor: null });
  expect(list.answers).toEqual([expect.objectContaining({ contactName: "Synthetic Person", answers: expect.objectContaining({ choice00: "A" }) })]);
  // The line under the name is the first thing written that is not how to reach them.
  expect(preview(list.answers[0]!.blocks, list.answers[0]!.answers)).toBe("=1+1");
  const id = list.answers[0]!.id;
  expect(await getCrmFormAnswer(fixture.db, people.owner, people.tenant, form.id, id)).toMatchObject({ answer: { id, contactName: "Synthetic Person" } });

  const file = await exportCrmFormAnswers(fixture.db, people.admin, people.tenant, form.id);
  const [header, line] = file.replace("\uFEFF", "").trim().split("\r\n");
  expect(header).toContain("Submitted (UTC),Person,Name,Email,Phone,Organization,Choice");
  expect(line).toContain("Synthetic Person");
  expect(line).toContain("'=1+1");
  const { rows } = await fixture.admin.query("select actor_id from audit_logs where tenant_id=$1 and target_id=$2 and action='crm.form.responses_export'", [people.tenant, form.id]);
  expect(rows).toEqual([{ actor_id: people.admin }]);
  // Settings' file holds every form's answers, one line per question answered, under the same rules.
  const all = await exportFormAnswers(fixture.db, people.admin, people.tenant);
  expect(all.body).toMatch(/\r\nAnswers screen,[^,]+,Synthetic Person,Choice,A\r\n/);
  expect(all.body).toContain(",'=1+1\r\n");
  expect((await exportFormAnswers(fixture.db, people.outsider, people.other)).body).not.toContain("Synthetic Person");
  await expect(exportFormAnswers(fixture.db, people.outsider, people.tenant)).rejects.toMatchObject({ status: 403 });
  // Archived forms are in the file too, and newer forms than the screen lists push none out.
  await fixture.admin.query(`insert into forms (tenant_id, id, name, created_by, created_at) select $1, gen_random_uuid(), 'Newer ' || n, $2, now() + n * interval '1 second' from generate_series(1, 205) n`, [people.tenant, people.admin]);
  await fixture.admin.query(`insert into form_versions (tenant_id, form_id, version, definition, created_by)
    select f.tenant_id, f.id, 1, v.definition, $3 from forms f, form_versions v where f.tenant_id = $1 and f.name like 'Newer %' and v.tenant_id = $1 and v.form_id = $2 and v.status = 'draft'`, [people.tenant, form.id, people.admin]);
  await fixture.admin.query("update forms set archived_at = now() where id = $1", [form.id]);
  expect((await exportFormAnswers(fixture.db, people.admin, people.tenant)).body).toMatch(/\r\nAnswers screen,[^,]+,Synthetic Person,Choice,A\r\n/);
  // Too much for one file: said, and nothing written.
  await expect(exportAllCrmFormAnswerRows(fixture.db, people.admin, people.tenant, 1)).rejects.toThrow("so nothing was saved");
  await fixture.admin.query("update forms set archived_at = null where id = $1", [form.id]);
  await fixture.admin.query("delete from form_versions where form_id in (select id from forms where tenant_id = $1 and name like 'Newer %')", [people.tenant]);
  await fixture.admin.query("delete from forms where tenant_id = $1 and name like 'Newer %'", [people.tenant]);

  for (const read of [
    () => listCrmFormAnswers(fixture.db, people.member, people.tenant, form.id),
    () => getCrmFormAnswer(fixture.db, people.member, people.tenant, form.id, id),
    () => exportCrmFormAnswers(fixture.db, people.member, people.tenant, form.id),
  ]) await expect(read()).rejects.toMatchObject({ status: 403 });
  await expect(listCrmFormAnswers(fixture.db, people.outsider, people.other, form.id)).rejects.toMatchObject({ status: 404 });
  // Search and "this week" run on the server over every kept answer, and a damaged cursor gives the first page.
  expect((await post("answers-screen", JSON.stringify(await body("answers-screen", { ...answers("second@example.test"), company0: "Choir group" })))).status).toBeLessThan(300);
  const found = async (options: { q?: string; week?: boolean; cursor?: string }) => (await listCrmFormAnswers(fixture.db, people.admin, people.tenant, form.id, options)).answers.length;
  expect(await found({ q: "choir" })).toBe(1);
  expect(await found({ q: "synthetic person" })).toBe(2);
  expect(await found({ q: "%" })).toBe(0);
  expect(await found({ week: true })).toBe(2);
  for (const cursor of ["nonsense", `2026-99-99T00:00:00.000000Z|${id}`, "2026-01-01T00:00:00.000000Z|------------------------------------"]) expect(await found({ cursor })).toBe(2);
  // The file holds every answer however many batches it takes.
  expect((await exportCrmFormAnswers(fixture.db, people.admin, people.tenant, form.id, 1)).trim().split("\r\n")).toHaveLength(3);
  // An answer is only found under its own form.
  const another = await draft();
  await expect(getCrmFormAnswer(fixture.db, people.admin, people.tenant, another.id, id)).rejects.toMatchObject({ status: 404 });
});

it("says a form is closed before anyone types, and keeps nothing sent afterwards (Free plan, 0404)", async () => {
  const form = await draft();
  await publish(form.id, "closed-for-now", form.revision);
  const request = await body("closed-for-now");
  // The ministry's extra 30 days are over and it has no room.
  await fixture.admin.query("insert into ministry_intake_grace(tenant_id,free_limit,started_at,ends_at,ended_at) values($1,0,now()-interval '31 days',now()-interval '1 day',now()-interval '1 day')", [people.tenant]);
  const responses = async () => (await fixture.admin.query("select count(*)::int n from crm_form_responses")).rows[0].n as number;
  const before = await responses();
  vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", "enforced");
  try {
    const shown = await get("closed-for-now");
    expect([shown.status, await shown.json()]).toEqual([404, { error: "closed" }]);
    const sent = await post("closed-for-now", JSON.stringify(request));
    expect([sent.status, await sent.json()]).toEqual([404, { error: "closed" }]);
    expect(await responses()).toBe(before);
    // A page shown while it was open carries a signed mark: it can still send for two hours. A made-up mark cannot.
    const openedBefore = openingMark(Buffer.from("37".repeat(32), "hex"), "form", "closed-for-now", new Date(Date.now() - 25 * 3600_000))!;
    const send = (mark: string) => POST(new Request(`${origin}/f/closed-for-now/submit`, { method: "POST", body: JSON.stringify(request),
      headers: { origin, "content-type": "application/json", "x-forwarded-for": fresh(), "x-form-opened": mark } }), ctx("closed-for-now"));
    await fixture.admin.query("update ministry_intake_grace set ended_at = now() - interval '1 hour'");
    expect((await send(openedBefore.replace(/.$/, (last) => last === "0" ? "1" : "0"))).status).toBe(404);
    expect((await send(openedBefore)).status).toBe(200);
    expect(await responses()).toBe(before + 1);
  } finally { vi.stubEnv("HARVEST_PLAN_ENFORCEMENT", ""); await fixture.admin.query("delete from ministry_intake_grace"); }
  expect((await get("closed-for-now")).status).toBe(200);
});

it("rejects malformed, oversized, cross-origin and spam requests, then applies a persistent quota", async () => {
  const form = await draft(definition => { definition.settings.spamCheck = true; });
  await publish(form.id, "spam-form", form.revision);
  const payload = await body("spam-form");
  const raw = JSON.stringify(payload);
  expect((await post("spam-form", raw, "https://cross-origin.example.test")).status).toBe(403);
  expect((await post("spam-form", raw, origin, "text/plain")).status).toBe(415);
  expect((await post("spam-form", "{")).status).toBe(400);
  expect((await post("spam-form", "x".repeat(32 * 1024 + 1))).status).toBe(413);
  expect((await post("spam-form", raw)).status).toBe(400); // Within the minimum presentation time.
  await new Promise(resolve => setTimeout(resolve, 1050));
  expect((await post("spam-form", JSON.stringify({ ...payload, website: "bot" }))).status).toBe(400);
  for (const bad of [
    { ...answers(), consent0: "no" }, { ...answers(), choice00: "injected" }, { ...answers(), invented: "unknown" },
    { ...answers(), email000: "outside@example.com" }, { ...answers(), phone000: "+12025551234" },
  ]) {
    expect((await post("spam-form", JSON.stringify({ ...payload, answers: bad }))).status).toBe(400);
  }
  expect((await post("spam-form", raw)).status).toBe(200);

  // Visitor and ministry buckets are keyed by salted hashes, never by address or slug alone.
  const { rows: scopes } = await fixture.admin.query("select scope from crm_form_quotas");
  expect(scopes.length).toBeGreaterThan(0);
  expect(scopes.every(row => /^(proof|visitor-form|visitor|ministry):/.test(row.scope) && !/198\.51\./.test(row.scope))).toBe(true);
});

it("keeps new responses for 90 days and freezes the ministry name into the publication", async () => {
  const form = await draft();
  await publish(form.id, "ninety-days", form.revision);
  expect((await post("ninety-days", JSON.stringify(await body("ninety-days", answers("ninety@example.test"))))).status).toBe(200);
  const { rows: [row] } = await fixture.admin.query(`select extract(epoch from (expires_at - submitted_at)) / 86400 as days from crm_form_responses where form_id=$1`, [form.id]);
  expect(Math.round(Number(row.days))).toBe(90);
  const manifest = await (await get("ninety-days")).json() as { ministryName: string };
  const { rows: [workspace] } = await fixture.admin.query("select name from workspaces where tenant_id=$1", [people.tenant]);
  expect(manifest.ministryName).toBe(workspace.name);
  await fixture.admin.query("update workspaces set name='Renamed ministry' where tenant_id=$1", [people.tenant]);
  expect((await (await get("ninety-days")).json() as { ministryName: string }).ministryName).toBe(workspace.name);
  await fixture.admin.query("update workspaces set name=$2 where tenant_id=$1", [people.tenant, workspace.name]);
});

it("avoids split-identity merges and creates the published pipeline destination for a Phone response", async () => {
  const created = await createPipeline(fixture.db, people.owner, people.tenant, { name: "Test pipeline" });
  const pipeline = created.id;
  const stage = created.stages.find(candidate => candidate.kind === "open")!.id;
  const form = await draft(definition => {
    definition.destination = { type: "pipeline", pipelineId: pipeline };
    definition.settings.hiddenSource = false;
    definition.settings.hiddenCampaign = false;
  });
  await publish(form.id, "pipeline-form", form.revision);
  const local = await campaign(people.tenant, people.owner, "Pipeline campaign");
  const phonePerson = await createContact(fixture.db, people.owner, people.tenant, { name: "Phone fixture", phone: "+12025550116" });
  await createContact(fixture.db, people.owner, people.tenant, { name: "Email fixture", email: "email-only@example.test" });
  const phoneOnly = { fullname: "No account needed", phone000: "+1 (202) 555-0116", consent0: "yes" };
  const payload = await body("pipeline-form", phoneOnly);
  for (const hidden of [{ campaign: local.id }, { qr: local.link.publicCode }]) {
    expect((await post("pipeline-form", JSON.stringify({ ...payload, ...hidden }))).status).toBe(400);
  }
  expect((await post("pipeline-form", JSON.stringify({ ...payload, answers: { ...phoneOnly, email000: "email-only@example.test" } }))).status).toBe(409);
  expect((await post("pipeline-form", JSON.stringify(payload))).status).toBe(200);
  expect((await fixture.admin.query("select contact_id,pipeline_id,stage_id,owner_user_id from opportunities where tenant_id=$1 and pipeline_id=$2",
    [people.tenant, pipeline])).rows).toEqual([{ contact_id: phonePerson.id, pipeline_id: pipeline, stage_id: stage, owner_user_id: people.member }]);
});

it("repoints responses on merge, deletes them on erasure, suppresses replay, and purges expired responses", async () => {
  const form = await draft();
  const publication = await publish(form.id, "rights-form", form.revision);
  const payload = await body("rights-form", answers("rights@example.test"));
  const send = () => post("rights-form", JSON.stringify(payload));
  expect((await send()).status).toBe(200);
  const source = (await fixture.admin.query("select contact_id from crm_form_responses where form_id=$1", [form.id])).rows[0].contact_id;
  const target = await createContact(fixture.db, people.owner, people.tenant, { name: "Merge target" });
  await mergeContacts(fixture.db, people.owner, people.tenant, target.id, { sourceId: source, sourceVersion: 1, targetVersion: target.version });
  expect(await listCrmFormResponses(fixture.db, people.admin, people.tenant, form.id, {})).toMatchObject({
    count: 1, responses: [{ contactId: target.id, answers: payload.answers }],
  });
  expect((await fixture.admin.query("select count(*)::int n from contacts where tenant_id=$1 and id=$2", [people.tenant, source])).rows[0].n).toBe(0);
  expect(await getContact(fixture.db, people.admin, people.tenant, target.id)).toMatchObject({
    sourceHistory: expect.arrayContaining([expect.objectContaining({ kind: "form", outcome: "created" })]),
  });
  const sourceEvent = (await fixture.admin.query("select id from contact_source_events where contact_id=$1 and kind='form'", [target.id])).rows[0].id;
  // The source tag moved to the kept contact on merge and is gone with the merged one.
  expect((await fixture.admin.query("select contact_id from contact_form_sources where version_id=$1", [publication!.versionId])).rows).toEqual([{ contact_id: target.id }]);
  await eraseContact(fixture.db, people.owner, people.tenant, target.id);
  expect((await send()).status).toBe(200);
  expect((await fixture.admin.query("select count(*)::int n from crm_form_responses where form_id=$1", [form.id])).rows[0].n).toBe(0);

  expect((await fixture.admin.query("select id from contact_source_events where id=$1", [sourceEvent])).rows).toEqual([]);
  expect((await fixture.admin.query("select count(*)::int n from contact_form_sources where contact_id in ($1, $2)", [target.id, source])).rows[0].n).toBe(0);

  const expired = await body("rights-form", answers("expires@example.test"));
  expect((await post("rights-form", JSON.stringify(expired))).status).toBe(200);
  expect(await getCrmForm(fixture.db, people.owner, people.tenant, form.id)).toMatchObject({ responseCount: 1 });
  await fixture.admin.query(`update crm_form_responses set submitted_at=now()-interval '31 days', expires_at=now()-interval '1 day' where form_id=$1`, [form.id]);
  expect(await getCrmForm(fixture.db, people.owner, people.tenant, form.id)).toMatchObject({ responseCount: 0 });
  expect(await listCrmFormResponses(fixture.db, people.admin, people.tenant, form.id, {})).toEqual({ count: 0, responses: [], nextCursor: null });
  // The response expired, but the person keeps the form as their source through the tag.
  const expiredPerson = (await fixture.admin.query("select contact_id from contact_form_sources where version_id=$1", [publication?.versionId])).rows;
  expect(expiredPerson).toHaveLength(1);
  const formRule = { s: serializeSourceRule(sourceRule.parse({ mode: "include", kinds: ["form"], forms: [publication?.versionId] })) };
  expect(await listContacts(fixture.db, people.owner, people.tenant, formRule)).toMatchObject({ total: 1 });
  // The Source column and the CSV export agree with the filter once the response has expired.
  const columns = { s: formRule.s, cols: "name,source" };
  expect((await listContacts(fixture.db, people.owner, people.tenant, columns)).rows.find(row => row.id === expiredPerson[0].contact_id)?.sourceKinds).toContain("form");
  const exported = await exportRecords(fixture.db, people.owner, people.tenant, "person", columns);
  expect(exported.body).toContain(`${message("Crm.sourceHistory.form")}`);
  expect(exported.body).not.toContain(message("Crm.sourceHistory.unknown"));
  expect(await listContacts(fixture.db, people.outsider, people.other, formRule)).toMatchObject({ total: 0 });
  expect(await purgeCrmFormResponses(fixture.db, people.admin, people.tenant)).toEqual({ removed: 1 });
  expect(await listContacts(fixture.db, people.owner, people.tenant, formRule)).toMatchObject({ total: 1 });
  expect((await listContacts(fixture.db, people.owner, people.tenant, {
    s: serializeSourceRule(sourceRule.parse({ mode: "exclude", kinds: ["form"] })) })).rows.some(row => row.id === expiredPerson[0].contact_id)).toBe(false);
  expect(await listContacts(fixture.db, people.member, people.tenant, formRule)).toMatchObject({ locked: "source_access" });
  expect((await fixture.admin.query("select count(*)::int n from crm_form_responses where form_id=$1", [form.id])).rows[0].n).toBe(0);
});

it("uses the same hosted source rules for list, count, saved views and export", async () => {
  const form = await draft(definition => { definition.title = "Welcome registration"; });
  const publication = await publish(form.id, "source-filter-form", form.revision);
  const version = publication!.versionId!;
  const local = await campaign(people.tenant, people.owner, "Source filter campaign");
  const payload = await body("source-filter-form", answers("source-filter@example.test"));
  expect((await post("source-filter-form", JSON.stringify({ ...payload, qr: local.link.publicCode }))).status).toBe(200);
  const [person] = (await fixture.admin.query("select contact_id from crm_form_responses where form_id=$1", [form.id])).rows;
  const manual = await createContact(fixture.db, people.owner, people.tenant, { name: "Source filter manual", email: "manual-source-filter@example.test" });
  await createContact(fixture.db, people.outsider, people.other, { name: "Other ministry", email: "source-filter@example.test" });

  form.definition.title = "Unpublished rename";
  await saveCrmForm(fixture.db, people.admin, people.tenant, form.id, { definition: form.definition, revision: form.revision });
  expect(await getContact(fixture.db, people.owner, people.tenant, person.contact_id)).toMatchObject({
    sourceHistory: [{ kind: "form", sourceLabel: "Welcome registration" }],
  });
  expect((await sourceOptions(fixture.db, people.admin, people.tenant)).hostedForms).toContainEqual({ id: version, name: "Welcome registration" });
  expect((await sourceOptions(fixture.db, people.outsider, people.other)).hostedForms).toEqual([]);

  const attributes = { kinds: ["form"], forms: [version], campaigns: [local.id], links: [local.link.id] };
  const include = sourceRule.parse({ mode: "include", ...attributes });
  const exclude = sourceRule.parse({ mode: "exclude", ...attributes });
  const actor = people.owner;
  const tenant = people.tenant;
  for (const [rule, expectedId, email] of [[include, person.contact_id, "source-filter@example.test"], [exclude, manual.id, "manual-source-filter@example.test"]] as const) {
    const state = fullState({ sources: [rule], columns: ["name", "source"] });
    const params = { s: serializeSourceRule(rule), cols: "name,source" };
    const list = await listContacts(fixture.db, actor, tenant, params);
    const count = await exportCount(fixture.db, actor, tenant, "person", params);
    const csv = await exportRecords(fixture.db, actor, tenant, "person", params);
    expect(list.rows.some(row => row.id === person.contact_id)).toBe(rule.mode === "include");
    expect(list.rows.some(row => row.id === manual.id)).toBe(rule.mode === "exclude");
    expect(list.total).toBe(count.total);
    expect(list.total).toBe(csv.rows);
    expect(csv.body).toContain(`,${email},`);
    expect(csv.body).not.toContain(rule.mode === "include" ? ",manual-source-filter@example.test," : ",source-filter@example.test,");
    const view = await createView(fixture.db, actor, tenant, { objectType: "person", name: `Hosted source ${rule.mode}`, state });
    const saved = await resolveListView(fixture.db, actor, tenant, "person", { view: view.id }, true,
      raw => listContacts(fixture.db, actor, tenant, raw));
    expect(saved.list.rows.map(row => row.id)).toContain(expectedId);
    expect(saved.list.rows.map(row => row.id)).toEqual(list.rows.map(row => row.id));
  }
  const kindOnly = { s: serializeSourceRule(sourceRule.parse({ mode: "include", kinds: ["form"] })) };
  expect(await listContacts(fixture.db, people.outsider, people.other, kindOnly)).toMatchObject({ total: 0 });
  expect(await exportCount(fixture.db, people.outsider, people.other, "person", kindOnly)).toMatchObject({ total: 0 });
  expect(await exportRecords(fixture.db, people.outsider, people.other, "person", kindOnly)).toMatchObject({ rows: 0 });
  expect(await listContacts(fixture.db, people.member, tenant, kindOnly)).toMatchObject({ locked: "source_access", total: 0 });
  expect(await listContacts(fixture.db, people.outsider, people.other, { s: serializeSourceRule(include) }))
    .toMatchObject({ locked: "invalid_source", total: 0 });
});

it("keeps one source tag per form when two people who both used the same form are merged", async () => {
  const form = await draft();
  const publication = await publish(form.id, "tag-merge-form", form.revision);
  for (const email of ["tag-one@example.test", "tag-two@example.test"]) {
    expect((await post("tag-merge-form", JSON.stringify(await body("tag-merge-form", answers(email))))).status).toBe(200);
  }
  const { rows: tags } = await fixture.admin.query("select contact_id, occurred_at, form_title from contact_form_sources where version_id=$1 order by occurred_at", [publication!.versionId]);
  expect(tags).toHaveLength(2);
  expect(tags[0].form_title).toBe(form.definition.title);
  const { rows: [target] } = await fixture.admin.query("select version from contacts where tenant_id=$1 and id=$2", [people.tenant, tags[1].contact_id]);
  await mergeContacts(fixture.db, people.owner, people.tenant, tags[1].contact_id, { sourceId: tags[0].contact_id, sourceVersion: 1, targetVersion: target.version });
  const { rows: after } = await fixture.admin.query("select contact_id, occurred_at from contact_form_sources where version_id=$1", [publication!.versionId]);
  expect(after).toEqual([{ contact_id: tags[1].contact_id, occurred_at: tags[0].occurred_at }]);
});

// Last: this test publishes a form in the second ministry.
it("lets the retention worker purge only expired hosted form responses", async () => {
  const form = await draft();
  const slug = "retention-worker-hosted";
  await publish(form.id, slug, form.revision);
  const old = await body(slug, { fullname: "Synthetic old", phone000: "+12025550131", consent0: "yes" });
  expect((await post(slug, JSON.stringify(old))).status).toBe(200);
  await fixture.admin.query(`update crm_form_responses set submitted_at=now()-interval '91 days', expires_at=now()-interval '1 day' where form_id=$1`, [form.id]);
  const fresh = await body(slug, { fullname: "Synthetic fresh", phone000: "+12025550132", consent0: "yes" });
  expect((await post(slug, JSON.stringify(fresh))).status).toBe(200);
  const freshRows = (await fixture.admin.query("select id from crm_form_responses where form_id=$1 and expires_at>now()", [form.id])).rows;
  expect(freshRows).toHaveLength(1);
  const { rows: [{ outcome }] } = await fixture.workerPool.query("select public.retention_run_rule('hosted_form_responses') as outcome");
  expect(outcome).toMatchObject({ deleted: 1, errorCode: null });
  expect((await fixture.admin.query("select id from crm_form_responses where form_id=$1", [form.id])).rows).toEqual(freshRows);
});

it("limits each visitor per form and across forms, charges proofs, and isolates visitors and ministries", async () => {
  // Stay clear of a minute boundary, which would reset the counters mid-test.
  const wait = 61_000 - (Date.now() % 60_000);
  if (wait < 15_000) await new Promise(resolve => setTimeout(resolve, wait));
  const slugs = ["limit-one", "limit-two", "limit-three", "limit-four", "limit-five"];
  for (const slug of slugs) { const form = await draft(); await publish(form.id, slug, form.revision); }
  const status = async (slug: string, visitor: string) => (await post(slug, "{", origin, "application/json", visitor)).status;
  // Five per minute per form: the sixth is limited with a neutral error; another visitor is unaffected.
  const noisy = "203.0.113.10";
  for (let n = 0; n < 5; n++) expect(await status("limit-one", noisy)).toBe(400);
  const limited = await post("limit-one", "{", origin, "application/json", noisy);
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("60");
  expect(await limited.json()).toEqual({ error: "rate_limited" });
  expect(await status("limit-one", "203.0.113.11")).toBe(400);
  expect(await status("limit-two", noisy)).toBe(400); // The form bucket is per form.
  // Twenty per minute across forms: noisy spent 6, so 14 more across forms are accepted and the next is limited.
  for (const slug of ["limit-two", "limit-three", "limit-four"]) {
    for (let n = 0; n < 5; n++) if (!(slug === "limit-two" && n === 4)) expect(await status(slug, noisy)).toBe(400);
  }
  expect(await status("limit-five", noisy)).toBe(429);
  expect(await status("limit-five", "203.0.113.12")).toBe(400);
  // Proofs: 30 per minute per visitor, and one visitor's cap does not affect another.
  const minter = "203.0.113.14";
  for (let n = 0; n < 30; n++) expect((await get("limit-one", minter)).status).toBe(200);
  expect((await get("limit-one", minter)).status).toBe(429);
  expect((await get("limit-one", "203.0.113.15")).status).toBe(200);
  // Unknown forms stay neutral, and a request with no usable address is refused before any lookup.
  expect((await get("no-such-form", minter)).status).toBe(404);
  expect((await GET(new Request(`${origin}/f/limit-one`), ctx("limit-one"))).status).toBe(503);
  // Ministry bucket: 300 per minute per ministry, independent of other ministries.
  const otherForm = await draft(undefined, people.outsider, people.other);
  await publish(otherForm.id, "other-ministry", otherForm.revision, people.outsider, people.other);
  await fixture.admin.query(`insert into crm_form_quotas(scope,minute,attempts)
    select 'ministry:' || $1::text, date_trunc('minute',clock_timestamp()) + step * interval '1 minute', 300 from generate_series(0,1) step
    on conflict (scope,minute) do update set attempts=300`, [people.tenant]);
  expect(await status("limit-two", "203.0.113.16")).toBe(429);
  expect(await status("other-ministry", "203.0.113.16")).toBe(400);
  const { rows: scopes } = await fixture.admin.query("select scope from crm_form_quotas");
  expect(scopes.every(row => /^(proof|visitor-form|visitor|ministry):/.test(row.scope) && !row.scope.includes("203.0.113."))).toBe(true);
});

it("tells a served form's visitor about the ministry only what its published, listed page shows", async () => {
  const owner = people.owner, tenant = people.tenant;
  const form = await draft();
  await publish(form.id, "ministry-card-form", form.revision);
  const ministry = async () => ((await (await get("ministry-card-form")).json()) as { ministry: unknown }).ministry;
  const asked = async (slug: string) => (await fixture.pool.query("select public.crm_form_public_ministry($1) as result", [slug])).rows[0].result;
  // No page yet.
  expect(await ministry()).toBeNull();

  const page = await saveBioDraft(fixture.db, owner, tenant, { version: 0, handle: "card-ministry", definition: { ...emptyBioDefinition("Card Ministry"), blocks: [] } });
  // Saved, not published.
  expect(await ministry()).toBeNull();
  await fixture.admin.query("update bio_pages set status='published', published=draft, published_at=now() where id=$1", [page.id]);
  expect(await ministry()).toEqual({ handle: "card-ministry", kind: null, city: null, logo: false });

  // A city in Settings shows only once the page itself shows the place.
  const { readMinistryDetails, saveMinistryProfile } = await import("../../src/server/ministry-profile");
  await saveMinistryProfile(fixture.db, owner, tenant, { version: (await readMinistryDetails(fixture.db, owner, tenant)).version, published: true, fields: { name: { value: "Card Ministry", visibility: "public" } },
    locations: [{ name: "Hall", address1: "1 Example Road", city: "Valletta", country: "Malta", primary: true, visibility: "public" }] });
  expect(await ministry()).toMatchObject({ city: null });
  await fixture.admin.query(`update bio_pages set published = jsonb_set(published, '{blocks}', '[{"type":"locations","id":"places01","hidden":false,"tab":"home","title":""}]') where id=$1`, [page.id]);
  expect(await ministry()).toMatchObject({ city: "Valletta" });

  // Unlisted, then unpublished: the same empty answer.
  await fixture.admin.query("update bio_pages set visibility='unlisted' where id=$1", [page.id]);
  expect(await ministry()).toBeNull();
  await fixture.admin.query("update bio_pages set visibility='public', status='draft', published=null, published_at=null where id=$1", [page.id]);
  expect(await ministry()).toBeNull();
  await fixture.admin.query("update bio_pages set status='published', published=draft, published_at=now() where id=$1", [page.id]);
  expect(await asked("ministry-card-form")).not.toBeNull();

  // It answers only for a form that is itself served.
  await transitionCrmForm(fixture.db, people.admin, tenant, form.id, { action: "retire" });
  expect(await asked("ministry-card-form")).toBeNull();
  expect(await asked("no-such-form")).toBeNull();
});

it("keeps draft form cover and logo pictures private until published and blocks cross-tenant file IDs (U03-11)", async () => {
  const { resolveCrmFormMedia } = await import("../../src/server/crm-form-submission");
  const { GET: GET_MEDIA } = await import("../../src/app/api/f/[slug]/media/[kind]/route");
  const makeFile = async (tenantId: string, ownerId: string, opts: { mime?: string; status?: string; key?: string } = {}) => {
    const id = randomUUID(), key = opts.key ?? `workspaces/${tenantId}/files/${id}`;
    await fixture.admin.query(
      `insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility)
       values ($1,$2,$3,$4,'pic.png',$5,123,$6,$7,'private')`,
      [id, tenantId, ownerId, key, opts.mime ?? "image/png", "a".repeat(64), opts.status ?? "ready"],
    );
    return { id, key };
  };

  const cover1 = await makeFile(people.tenant, people.admin);
  const cover2 = await makeFile(people.tenant, people.admin);
  const logo1 = await makeFile(people.tenant, people.admin);
  const pdf = await makeFile(people.tenant, people.admin, { mime: "application/pdf" });
  const pending = await makeFile(people.tenant, people.admin, { status: "pending" });

  // Seed another ministry and its private file.
  const otherTenant = randomUUID(), otherOwner = `media-other-${randomUUID()}`;
  await fixture.admin.query("insert into users(id,name,email) values($1,'Other Owner',$2)", [otherOwner, `${otherOwner}@example.test`]);
  await fixture.admin.query("insert into workspaces(tenant_id,name,created_by) values($1,'Other Ministry',$2)", [otherTenant, otherOwner]);
  await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'owner')", [otherTenant, otherOwner]);
  const otherFile = await makeFile(otherTenant, otherOwner);

  // Draft with private cover + logo is NOT accessible anonymously.
  const form = await draft(d => { d.coverFileId = cover1.id; d.logoFileId = logo1.id; d.cover = "dawn"; d.logoUrl = "https://example.org/fallback.png"; });
  expect(await resolveCrmFormMedia(fixture.db, "media-privacy-form", "cover")).toBeNull();
  expect(await resolveCrmFormMedia(fixture.db, "media-privacy-form", "logo")).toBeNull();
  expect((await GET_MEDIA(new Request(`${origin}/api/f/media-privacy-form/media/cover`), { params: Promise.resolve({ slug: "media-privacy-form", kind: "cover" }) })).status).toBe(404);

  // Cross-tenant, non-image, and non-ready file IDs are rejected on save.
  await expect(saveCrmForm(fixture.db, people.admin, people.tenant, form.id, { definition: { ...form.definition, coverFileId: otherFile.id }, revision: form.revision })).rejects.toMatchObject({ status: 400 });
  await expect(saveCrmForm(fixture.db, people.admin, people.tenant, form.id, { definition: { ...form.definition, logoFileId: pdf.id }, revision: form.revision })).rejects.toMatchObject({ status: 400 });
  await expect(saveCrmForm(fixture.db, people.admin, people.tenant, form.id, { definition: { ...form.definition, coverFileId: pending.id }, revision: form.revision })).rejects.toMatchObject({ status: 400 });

  // Publish: media resolver now serves ONLY the published cover and logo, and manifest hides raw file UUIDs.
  await publish(form.id, "media-privacy-form", form.revision);
  const manifestRes = await get("media-privacy-form");
  expect(manifestRes.status).toBe(200);
  const manifestText = await manifestRes.text();
  expect(manifestText).not.toContain(cover1.id);
  expect(manifestText).not.toContain(logo1.id);
  const manifest = JSON.parse(manifestText) as { coverUrl: string | null; logoUrl: string };
  expect(manifest.coverUrl).toMatch(/^\/api\/f\/media-privacy-form\/media\/cover\?v=/);
  expect(manifest.logoUrl).toMatch(/^\/api\/f\/media-privacy-form\/media\/logo\?v=/);
  expect((await resolveCrmFormMedia(fixture.db, "media-privacy-form", "cover"))?.key).toBe(cover1.key);
  expect((await resolveCrmFormMedia(fixture.db, "media-privacy-form", "logo"))?.key).toBe(logo1.key);

  // Replacing draft cover does NOT expose the new draft picture before republishing.
  const updated = await saveCrmForm(fixture.db, people.admin, people.tenant, form.id, {
    definition: { ...form.definition, coverFileId: cover2.id, logoFileId: null },
    revision: form.revision,
  });
  expect((await resolveCrmFormMedia(fixture.db, "media-privacy-form", "cover"))?.key).toBe(cover1.key);
  expect((await resolveCrmFormMedia(fixture.db, "media-privacy-form", "logo"))?.key).toBe(logo1.key);

  // Republishing switches to cover2 and stops serving the old logo picture.
  await publish(form.id, "media-privacy-form", updated.revision);
  expect((await resolveCrmFormMedia(fixture.db, "media-privacy-form", "cover"))?.key).toBe(cover2.key);
  expect(await resolveCrmFormMedia(fixture.db, "media-privacy-form", "logo")).toBeNull();
  const afterRepublish = await (await get("media-privacy-form")).json() as { logoUrl: string };
  expect(afterRepublish.logoUrl).toBe("https://example.org/fallback.png");

  // Unpublishing (retiring) immediately cuts off anonymous media access.
  await transitionCrmForm(fixture.db, people.admin, people.tenant, form.id, { action: "retire" });
  expect(await resolveCrmFormMedia(fixture.db, "media-privacy-form", "cover")).toBeNull();

  // Database trigger blocks cross-tenant file IDs on crm_form_publications even via privileged SQL.
  const pubRow = (await fixture.admin.query("select version_id from crm_form_publications where tenant_id=$1 and form_id=$2 limit 1", [people.tenant, form.id])).rows[0];
  await expect(fixture.admin.query("update crm_form_publications set cover_file_id=$1 where tenant_id=$2 and form_id=$3 and version_id=$4", [otherFile.id, people.tenant, form.id, pubRow.version_id])).rejects.toThrow(/form media/);
});

it("cuts off media for archived forms, denies unreadable files via mayRead, and returns safe media headers (U03-11)", async () => {
  const { resolveCrmFormMedia } = await import("../../src/server/crm-form-submission");
  const { GET: GET_MEDIA } = await import("../../src/app/api/f/[slug]/media/[kind]/route");
  const { changeMemberAccess } = await import("../../src/server/access");
  const makePng = async (ownerId: string) => {
    const id = randomUUID(), key = `workspaces/${people.tenant}/files/${id}`;
    await fixture.admin.query(
      `insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility)
       values ($1,$2,$3,$4,'pic.png','image/png',4,$5,'ready','private')`,
      [id, people.tenant, ownerId, key, "b".repeat(64)],
    );
    return { id, key };
  };

  // 1. Response headers on 200 OK
  const cover = await makePng(people.admin);
  const form = await draft(d => { d.coverFileId = cover.id; });
  await publish(form.id, "media-headers-form", form.revision);
  openPrivateFileMock.mockImplementationOnce(async () => new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array([137, 80, 78, 71])); controller.close(); },
  }));
  const mediaRes = await GET_MEDIA(new Request(`${origin}/api/f/media-headers-form/media/cover`), { params: Promise.resolve({ slug: "media-headers-form", kind: "cover" }) });
  expect(mediaRes.status).toBe(200);
  expect(mediaRes.headers.get("content-type")).toBe("image/png");
  expect(mediaRes.headers.get("cache-control")).toBe("no-store");
  expect(mediaRes.headers.get("x-content-type-options")).toBe("nosniff");
  expect(mediaRes.headers.get("referrer-policy")).toBe("no-referrer");

  // 2. Archived form immediately cuts off resolveCrmFormMedia and GET_MEDIA
  await fixture.admin.query("update forms set archived_at = now() where tenant_id = $1 and id = $2", [people.tenant, form.id]);
  expect(await resolveCrmFormMedia(fixture.db, "media-headers-form", "cover")).toBeNull();
  expect((await GET_MEDIA(new Request(`${origin}/api/f/media-headers-form/media/cover`), { params: Promise.resolve({ slug: "media-headers-form", kind: "cover" }) })).status).toBe(404);

  // 3. No permission (mayRead denial): collaborator with crm:manage only cannot attach another user's private file
  const collab = `media-collab-${randomUUID()}`;
  await fixture.admin.query("insert into users(id,name,email) values($1,'Forms Collab',$2)", [collab, `${collab}@example.test`]);
  await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'member')", [people.tenant, collab]);
  await changeMemberAccess(fixture.db, people.owner, people.tenant, { userId: collab, role: "collaborator", grants: { crm: "manage" } });
  const collabForm = await draft(undefined, collab);
  const adminPrivateFile = await makePng(people.admin);
  await expect(saveCrmForm(fixture.db, collab, people.tenant, collabForm.id, {
    definition: { ...collabForm.definition, coverFileId: adminPrivateFile.id },
    revision: collabForm.revision,
  })).rejects.toMatchObject({ status: 400 });
});

it("handles deleted pictures, social uploads, narrowed read rule, fallback flags, and helper preview (U03-11)", async () => {
  const { resolveCrmFormMedia } = await import("../../src/server/crm-form-submission");
  const { GET: GET_MEDIA } = await import("../../src/app/api/f/[slug]/media/[kind]/route");
  const { changeMemberAccess } = await import("../../src/server/access");
  const { formMediaPicture } = await import("../../src/server/crm-forms");

  const makeFile = async (opts: { ownerId?: string; status?: string; mime?: string; socialUpload?: boolean } = {}) => {
    const id = randomUUID(), key = `workspaces/${people.tenant}/files/${id}`;
    await fixture.admin.query(
      `insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status, visibility, social_upload, media_metadata)
       values ($1,$2,$3,$4,'pic.png',$5,4,$6,$7,'private',$8,$9::jsonb)`,
      [id, people.tenant, opts.ownerId ?? people.admin, key, opts.mime ?? "image/png", "c".repeat(64), opts.status ?? "ready", opts.socialUpload ?? false, opts.socialUpload ? JSON.stringify({ width: 10, height: 10 }) : null],
    );
    return { id, key };
  };

  // Fix 3: social_upload file cannot be attached, published, or served.
  const socialPic = await makeFile({ socialUpload: true });
  const socialForm = await draft();
  await expect(saveCrmForm(fixture.db, people.admin, people.tenant, socialForm.id, {
    definition: { ...socialForm.definition, coverFileId: socialPic.id },
    revision: socialForm.revision,
  })).rejects.toMatchObject({ status: 400 });
  const pubTarget = await draft();
  await publish(pubTarget.id, "social-guard-form", pubTarget.revision);
  const pubRow = (await fixture.admin.query("select version_id from crm_form_publications where tenant_id=$1 and form_id=$2 limit 1", [people.tenant, pubTarget.id])).rows[0];
  await expect(fixture.admin.query("update crm_form_publications set cover_file_id=$1 where tenant_id=$2 and form_id=$3 and version_id=$4", [socialPic.id, people.tenant, pubTarget.id, pubRow.version_id])).rejects.toThrow(/form media/);

  // Fix 4: crm_form_definer_files_read policy explicitly filters ready, not social_upload, and allowed image mimes.
  const policyDef = (await fixture.admin.query<{ qual: string }>(
    "select qual from pg_policies where schemaname = 'public' and tablename = 'files' and policyname = 'crm_form_definer_files_read'",
  )).rows[0]?.qual ?? "";
  expect(policyDef).toMatch(/ready/);
  expect(policyDef).toMatch(/social_upload/);
  expect(policyDef).toMatch(/image\/jpeg/);

  // Fix 2 & Fix 5: deleted picture does not block saving other edits; publish names cover or logo; visitor gets fallback flags.
  const liveCover = await makeFile();
  const liveLogo = await makeFile();
  const f = await draft(d => { d.coverFileId = liveCover.id; d.logoFileId = liveLogo.id; d.cover = "sea"; d.logoUrl = "https://example.org/logo.png"; });
  await publish(f.id, "deleted-media-form", f.revision);
  await fixture.admin.query("update files set status='deleted', deleted_at=now() where tenant_id=$1 and id=$2", [people.tenant, liveCover.id]);

  // Saving unrelated title change while deleted cover is already attached succeeds.
  const savedAfterDelete = await saveCrmForm(fixture.db, people.admin, people.tenant, f.id, {
    definition: { ...f.definition, title: "Updated Title" },
    revision: f.revision,
  });
  expect(savedAfterDelete.revision).toBe(f.revision + 1);

  // Publishing with deleted cover fails with a message naming "cover".
  await expect(publish(f.id, "deleted-media-form", savedAfterDelete.revision)).rejects.toThrow(/cover/i);

  // Fix 5: visitor manifest sets hasCover=false (coverUrl=null) and keeps hasLogo=true for the live logo.
  const manifest = await (await get("deleted-media-form")).json() as { cover: string; coverUrl: string | null; logoUrl: string };
  expect(manifest.cover).toBe("sea");
  expect(manifest.coverUrl).toBeNull();
  expect(manifest.logoUrl).toMatch(/^\/api\/f\/deleted-media-form\/media\/logo\?v=/);
  expect(await resolveCrmFormMedia(fixture.db, "deleted-media-form", "cover")).toBeNull();
  expect((await GET_MEDIA(new Request(`${origin}/api/f/deleted-media-form/media/cover`), { params: Promise.resolve({ slug: "deleted-media-form", kind: "cover" }) })).status).toBe(404);

  // Fix 6: collaborator with crm:manage only (no office:files) can preview THIS form's attached cover via formMediaPicture.
  const helper = `media-helper-${randomUUID()}`;
  await fixture.admin.query("insert into users(id,name,email) values($1,'Form Helper',$2)", [helper, `${helper}@example.test`]);
  await fixture.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values($1,$2,'member')", [people.tenant, helper]);
  await changeMemberAccess(fixture.db, people.owner, people.tenant, { userId: helper, role: "collaborator", grants: { crm: "manage" } });
  const logoPreview = await formMediaPicture(fixture.db, helper, people.tenant, f.id, "logo");
  expect(logoPreview).toMatchObject({ key: liveLogo.key, mime: "image/png" });
  // Deleted cover returns 404 via formMediaPicture too.
  await expect(formMediaPicture(fixture.db, helper, people.tenant, f.id, "cover")).rejects.toMatchObject({ status: 404 });
});



