import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import { testDatabase } from "../database";
import { withTenant, withUser } from "../../src/server/tenancy";
import { createWorkspace } from "../../src/server/workspaces";
import { clearResume, getResume, saveResume } from "../../src/server/onboarding-resume";
import { firstSteps, changeFirstSteps, firstStepsSettings } from "../../src/server/first-steps";
import { getPlanWish, setPlanWish } from "../../src/server/plan-wishes";
import { saveOnboarding, skipOnboarding } from "../../src/server/account-profile";
import { personalFirstSteps, personalFirstStepsHidden, setPersonalFirstStepsHidden, startPersonalNextSteps } from "../../src/server/personal-first-steps";
import { createCampaign } from "../../src/server/campaigns";
import { createContact } from "../../src/server/contacts";
import { createCommunity, getCommunity, publishCommunity, updateCommunity } from "../../src/server/communities";
import { enterCommunity } from "../../src/server/community-joining";
import { followReadingPlan } from "../../src/server/reading-plans";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { resumeSteps, wishIntervals, wishPlans } from "../../src/lib/onboarding-store";
import { planIds } from "../../src/lib/plan-catalog";
import { goalIds } from "../../src/lib/first-run";
import { audiences } from "../../src/lib/audience";

vi.mock("server-only", () => ({}));
// The three onboarding tables: the unfinished answers (own row), "Tell me when it opens" (the owner's) and "First steps" (owners and admins).
let f: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  for (const id of ["ana", "ben", "cat", "dan", "eve"]) await f.admin.query("insert into users(id,name,email,email_verified) values ($1,$1,$2,true)", [id, `${id}@example.invalid`]);
}, 120_000);
afterAll(async () => { await f?.close(); });

const answers = { audience: "church", goal: "giving", ministryName: "Grace Church", step: "plan" } as const;
const count = async (table: string) => Number((await f.admin.query(`select count(*) as n from ${table}`)).rows[0].n);
const exported = async (user: string) => (await withUser(f.db, user, (tx) => tx.execute<{ v: { data: Record<string, unknown[]> } }>(sql`select public.account_export() as v`))).rows[0].v.data;

it("the database lists exactly what the code lists", async () => {
  const checks = Object.fromEntries((await f.admin.query("select conname, pg_get_constraintdef(oid) as d from pg_constraint where conname ~ '^(onboarding_resume|plan_wishes|ministry_first_steps)_' and contype = 'c'")).rows.map((row) => [row.conname, row.d as string]));
  const listed = (name: string) => [...checks[name]!.matchAll(/'([a-z_]+)'::text/g)].map((match) => match[1]);
  expect(listed("onboarding_resume_step")).toEqual([...resumeSteps]);
  expect(listed("onboarding_resume_goal")).toEqual([...goalIds]);
  expect(listed("onboarding_resume_audience")).toEqual([...audiences]);
  expect(listed("ministry_first_steps_goal")).toEqual([...goalIds]);
  expect(listed("plan_wishes_plan")).toEqual([...wishPlans]);
  expect(wishPlans).toEqual(planIds.filter((id) => id !== "free"));
  for (const name of ["onboarding_resume_wish_plan"]) expect(listed(name)).toEqual([...wishPlans]);
  for (const name of ["onboarding_resume_wish_interval", "plan_wishes_interval"]) expect(listed(name)).toEqual([...wishIntervals]);
});

it("keeps one person's answers to themselves, refuses bad input and forgets them after 90 days", async () => {
  await saveResume(f.db, "ana", answers);
  await saveResume(f.db, "ana", { ...answers, step: "name" });
  expect(await getResume(f.db, "ana")).toEqual({ ...answers, step: "name", wishPlan: null, wishInterval: null });
  // The wish stays with the person until the ministry exists, on any device.
  await saveResume(f.db, "ana", { ...answers, wishPlan: "starter", wishInterval: "year" });
  expect(await getResume(f.db, "ana")).toMatchObject({ wishPlan: "starter", wishInterval: "year" });
  expect(await getResume(f.db, "ben")).toBeNull();
  expect((await withUser(f.db, "ben", (tx) => tx.execute(sql`select 1 from onboarding_resume`))).rows).toEqual([]);
  expect(() => saveResume(f.db, "ana", { ...answers, ministryName: "a\nb" })).toThrow();
  expect(() => saveResume(f.db, "ana", { ...answers, step: "welcome" })).toThrow();
  await f.admin.query("update onboarding_resume set updated_at = now() - interval '91 days' where user_id = 'ana'");
  expect(await getResume(f.db, "ana")).toBeNull();
  expect(await count("onboarding_resume")).toBe(0);
  await saveResume(f.db, "ana", answers);
  await clearResume(f.db, "ana");
  expect(await getResume(f.db, "ana")).toBeNull();
});

it("two 'create' requests of one first run make one ministry, with its first steps and its wish", async () => {
  await saveResume(f.db, "ana", answers);
  const create = () => createWorkspace(f.db, "ana", "Grace Church", "church", "UTC", { goal: "giving", setup: true, wish: "pro", wishInterval: "year" });
  const [first, second] = await Promise.all([create(), create()]);
  expect(second.tenantId).toBe(first.tenantId);
  expect(await count("workspaces")).toBe(1);
  expect((await f.admin.query("select plan, billing_interval, created_by from plan_wishes")).rows).toEqual([{ plan: "pro", billing_interval: "year", created_by: "ana" }]);
  expect(await getResume(f.db, "ana")).toBeNull();
  // A save that was still on its way does not put the answers back.
  await saveResume(f.db, "ana", answers);
  expect(await count("onboarding_resume")).toBe(0);
  // Another name is never answered with the ministry that exists, and nothing else gets a second one.
  await expect(createWorkspace(f.db, "ana", "Other Church", "church", "UTC", { goal: null, setup: true })).rejects.toMatchObject({ status: expect.any(Number) });
  await expect(createWorkspace(f.db, "ana", "Grace Church", "church", "UTC", { goal: null })).rejects.toThrow();
});

it("shows first steps to the ministry's owner and admins only, and hides them for all of them", async () => {
  const tenant = (await f.admin.query("select tenant_id from workspaces where name = 'Grace Church'")).rows[0].tenant_id as string;
  for (const [id, role] of [["ben", "admin"], ["cat", "member"], ["dan", "collaborator"]]) await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,$3)", [tenant, id, role]);
  await f.admin.query("insert into workspace_member_access(tenant_id,user_id,area,level,granted_by) values ($1,'dan','settings','manage','ana')", [tenant]);
  const rows = (user: string, table: string) => withTenant(f.db, user, tenant, "workspace:read", async (tx) => (await tx.execute(sql.raw(`select 1 from ${table}`))).rows.length);
  expect((await firstSteps(f.db, "ana", tenant))?.steps.length).toBeGreaterThan(0);
  expect(await firstSteps(f.db, "ben", tenant)).not.toBeNull();
  for (const user of ["cat", "dan"]) {
    expect(await firstSteps(f.db, user, tenant)).toBeNull();
    expect(await rows(user, "ministry_first_steps")).toBe(0);
    await expect(changeFirstSteps(f.db, user, tenant, { hidden: true })).rejects.toMatchObject({ status: 403 });
    await expect(changeFirstSteps(f.db, user, tenant, { goal: "events" })).rejects.toMatchObject({ status: 403 });
  }
  await expect(firstSteps(f.db, "eve", tenant)).rejects.toThrow();
  // The wish is the owner's.
  expect(await rows("ana", "plan_wishes")).toBe(1);
  expect(await rows("ben", "plan_wishes")).toBe(0);
  // Either may change the goal; the list follows it. Only the known goals are accepted, one change at a time.
  const before = (await firstSteps(f.db, "ana", tenant))!.goal!;
  await changeFirstSteps(f.db, "ben", tenant, { goal: "events" });
  expect((await firstSteps(f.db, "ana", tenant))?.steps.map((step) => step.id)).toEqual(["event", "times", "people", "share"]);
  await expect(changeFirstSteps(f.db, "ana", tenant, { goal: "other" })).rejects.toThrow();
  await expect(changeFirstSteps(f.db, "ana", tenant, { goal: "events", hidden: true })).rejects.toThrow();
  await changeFirstSteps(f.db, "ana", tenant, { goal: before });
  await changeFirstSteps(f.db, "ben", tenant, { hidden: true });
  expect(await firstSteps(f.db, "ana", tenant)).toBeNull();
  expect(await firstStepsSettings(f.db, "ana", tenant)).toMatchObject({ hidden: true, offered: true });
  await expect(firstStepsSettings(f.db, "cat", tenant)).rejects.toMatchObject({ status: 403 });
  await changeFirstSteps(f.db, "ana", tenant, { hidden: false });
  expect(await firstSteps(f.db, "ana", tenant)).not.toBeNull();
});

it("ticks each step from the ministry's own records, as an admin who belongs to no community sees them", async () => {
  const tenant = (await f.admin.query("select tenant_id from workspaces where name = 'Grace Church'")).rows[0].tenant_id as string;
  const done = async () => Object.fromEntries((await firstSteps(f.db, "ben", tenant))!.steps.map((step) => [step.id, step.done]));
  const goals = [...goalIds, null];
  const seen: Record<string, boolean> = {};
  // Every type and goal: each step's tick is asked as that admin, without a refusal.
  const type = (await f.admin.query("select audience from workspaces where tenant_id = $1", [tenant])).rows[0].audience as string | null;
  for (const audience of [...audiences, null]) {
    await f.admin.query("update workspaces set audience = $2 where tenant_id = $1", [tenant, audience]);
    for (const goal of goals) {
      await f.admin.query("update ministry_first_steps set goal = $2 where tenant_id = $1", [tenant, goal]);
      Object.assign(seen, await done());
    }
  }
  await f.admin.query("update workspaces set audience = $2 where tenant_id = $1", [tenant, type]);
  // A closed area is left out and replaced; four stay.
  const closed = await firstSteps(f.db, "ben", tenant, []);
  expect(closed!.steps).toHaveLength(4);
  expect(closed!.steps.map((step) => step.id).filter((id) => ["event", "share", "ways", "gift", "receipt", "community", "post", "invite", "page", "course", "partners"].includes(id))).toEqual([]);
  // Every step of every goal can be asked without a refusal, and starts open except the team (two were added above).
  expect(Object.entries(seen).filter(([, value]) => value).map(([id]) => id)).toEqual(["team"]);
  await f.admin.query("update ministry_first_steps set goal = 'events' where tenant_id = $1", [tenant]);
  await f.admin.query("insert into events(tenant_id,id,title,time_zone,starts_at,ends_at) values ($1,gen_random_uuid(),'Picnic','UTC',now() + interval '200 days',now() + interval '201 days')", [tenant]);
  expect((await done()).event).toBe(true);
  expect((await done()).share).toBe(false);
  await f.admin.query("update events set status = 'published', published_at = now() where tenant_id = $1", [tenant]);
  expect((await done()).share).toBe(true);
  // What was done stays ticked when the goal or the type changes.
  await f.admin.query("update ministry_first_steps set goal = 'connect' where tenant_id = $1", [tenant]);
  expect((await done()).times).toBe(false);
  await f.admin.query("insert into ministry_profiles(tenant_id) values ($1) on conflict do nothing", [tenant]);
  await f.admin.query("insert into ministry_locations(tenant_id,name,address1,city,country,service_times) values ($1,'Main','1 Road','Lisbon','PT','[\"Sunday 10:00\"]')", [tenant]);
  expect((await done()).times).toBe(true);
  await f.admin.query("update workspaces set audience = 'evangelist_missionary' where tenant_id = $1", [tenant]);
  expect((await done()).trip).toBe(false);
  const trip = await createCampaign(f.db, "ana", tenant, { name: "Trip", type: "mission_trip" }, "first-steps-trip");
  expect(trip).toBeTruthy();
  expect((await done()).trip).toBe(true);
  await f.admin.query("update ministry_first_steps set goal = 'events' where tenant_id = $1", [tenant]);
  expect((await done()).trip).toBe(true);
  await f.admin.query("update workspaces set audience = $2 where tenant_id = $1", [tenant, type]);
  expect((await done()).event).toBe(true);
  // The first list done (a church organizing events), the card becomes "Next steps" and stays that list.
  await createContact(f.db, "ana", tenant, { name: "Visitor" });
  const next = (await firstSteps(f.db, "ben", tenant))!;
  expect([next.list, ...next.steps.map((step) => step.id)]).toEqual(["next", "followUp", "page", "form"]);
  expect((await firstSteps(f.db, "ben", tenant))!.steps.map((step) => step.id)).toEqual(["followUp", "page", "form"]);
  // A form's answer is deleted after 90 days: what was seen done stays done, so a finished list never comes back.
  await f.admin.query("set session_replication_role = replica");
  await f.admin.query("insert into crm_form_responses(tenant_id,id,form_id,version_id,contact_id,labels,answers,consent_block_id,request_hash,created_contact,expires_at) values ($1,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'{}','{\"c\":\"yes\"}','c',repeat('a',64),false,now() + interval '90 days')", [tenant]);
  await f.admin.query("set session_replication_role = origin");
  await changeFirstSteps(f.db, "ben", tenant, { goal: "connect" });
  const replies = async () => (await f.admin.query("select steps_done ? 'replies' as kept, steps_done ? 'event' as event from ministry_first_steps where tenant_id = $1", [tenant])).rows[0];
  await firstSteps(f.db, "ben", tenant);
  expect(await replies()).toEqual({ kept: true, event: true });
  await f.admin.query("delete from crm_form_responses where tenant_id = $1", [tenant]);
  await f.admin.query("delete from events where tenant_id = $1", [tenant]).catch(() => undefined);
  await firstSteps(f.db, "ben", tenant);
  expect(await replies()).toEqual({ kept: true, event: true });
  await changeFirstSteps(f.db, "ben", tenant, { goal: "events" });
  expect((await firstSteps(f.db, "ben", tenant))!.list).toBe("next");
  // Another goal reads its own first list again; going back shows the same second list.
  await changeFirstSteps(f.db, "ben", tenant, { goal: "giving" });
  expect((await firstSteps(f.db, "ben", tenant))!.list).toBe("first");
  await changeFirstSteps(f.db, "ben", tenant, { goal: "events" });
  expect((await firstSteps(f.db, "ben", tenant))!.list).toBe("next");
});

it("lets only the owner say 'Tell me when it opens' for an existing ministry, and take it back", async () => {
  const tenant = (await f.admin.query("select tenant_id from workspaces where name = 'Grace Church'")).rows[0].tenant_id as string;
  for (const user of ["ben", "cat", "eve"]) {
    await expect(setPlanWish(f.db, user, tenant, { plan: "starter", interval: "month" })).rejects.toThrow();
    await expect(getPlanWish(f.db, user, tenant)).rejects.toThrow();
  }
  await expect(setPlanWish(f.db, "ana", tenant, { plan: "free" })).rejects.toThrow();
  await setPlanWish(f.db, "ana", tenant, { plan: "organization", interval: "month" });
  expect(await getPlanWish(f.db, "ana", tenant)).toMatchObject({ plan: "organization" });
  await setPlanWish(f.db, "ana", tenant, { plan: "starter", interval: "month" });
  expect(await getPlanWish(f.db, "ana", tenant)).toEqual({ plan: "starter", interval: "month" });
  await setPlanWish(f.db, "ana", tenant, { plan: "organization", interval: "year" });
  expect((await f.admin.query("select plan, billing_interval from plan_wishes")).rows).toEqual([{ plan: "organization", billing_interval: "year" }]);
  await setPlanWish(f.db, "ana", tenant, { plan: null });
  expect(await count("plan_wishes")).toBe(0);
  await setPlanWish(f.db, "ana", tenant, { plan: "pro", interval: "year" });
});

it("gives the personal First steps to accounts that begin with the first run, never to older ones, and ticks them from real records", async () => {
  for (const id of ["new-person", "skipper", "older"]) await f.admin.query("insert into users(id,name,email,email_verified) values ($1,$1,$2,true)", [id, `${id}@example.invalid`]);
  // An account from before has its profile finished already: saving it again never brings the card.
  await f.admin.query("insert into user_profiles(user_id, onboarding_completed_at) values ('older', now())");
  await saveOnboarding(f.db, "older", { name: "Older", cityRegion: null });
  expect(await personalFirstSteps(f.db, "older")).toBeNull();
  await setPersonalFirstStepsHidden(f.db, "older", { hidden: false });
  expect(await personalFirstSteps(f.db, "older")).toBeNull();
  await skipOnboarding(f.db, "skipper");
  expect(await personalFirstSteps(f.db, "skipper")).not.toBeNull();
  await saveOnboarding(f.db, "new-person", { name: "New Person", cityRegion: "Lisbon" });
  expect(await personalFirstSteps(f.db, "new-person")).toEqual({ city: "Lisbon", next: null, done: { plan: false, church: false, community: false, verse: false, note: false, event: false } });
  const tenant = (await f.admin.query("select tenant_id from workspaces where name = 'Grace Church'")).rows[0].tenant_id as string;
  await f.admin.query("insert into church_follows(user_id, tenant_id) values ('new-person', $1)", [tenant]);
  expect((await personalFirstSteps(f.db, "new-person"))!.done).toEqual({ plan: false, church: true, community: false, verse: false, note: false, event: false });
  // Joining a community and starting a reading plan, through the same functions the screens use, each tick for the person.
  const community = (await createCommunity(f.db, "ana", tenant, { name: "Morning Circle", slug: "morning-circle" })).id;
  const version = async () => (await getCommunity(f.db, "ana", tenant, community)).version;
  await updateCommunity(f.db, "ana", tenant, community, { version: await version(), allowOpen: true, visibility: "listed" });
  await publishCommunity(f.db, "ana", tenant, community, { version: await version(), published: true });
  await enterCommunity(f.db, "new-person", "morning-circle", { rulesVersion: 0, adult: true });
  expect((await personalFirstSteps(f.db, "new-person"))!.done).toMatchObject({ community: true, plan: false });
  const plan = (await f.admin.query("insert into reading_plans(tenant_id, draft, published, status) values ($1, '{}', '{}', 'approved') returning id", [tenant])).rows[0].id as string;
  await followReadingPlan(f.db, "new-person", plan);
  expect((await personalFirstSteps(f.db, "new-person"))!.done).toMatchObject({ community: true, plan: true });
  // The second list is fixed the first time it starts and never replaced.
  await startPersonalNextSteps(f.db, "new-person", ["verse", "note"]);
  await startPersonalNextSteps(f.db, "new-person", ["event"]);
  expect((await personalFirstSteps(f.db, "new-person"))!.next).toEqual(["verse", "note"]);
  await f.admin.query("insert into personal_notes(user_id, title, body) values ('new-person', 'A note', 'Text')");
  expect((await personalFirstSteps(f.db, "new-person"))!.done.note).toBe(true);
  // A note removed later does not untick its step.
  await f.admin.query("delete from personal_notes where user_id = 'new-person'");
  expect((await personalFirstSteps(f.db, "new-person"))!.done.note).toBe(true);
  await setPersonalFirstStepsHidden(f.db, "new-person", { hidden: true });
  expect(await personalFirstSteps(f.db, "new-person")).toBeNull();
  expect(await personalFirstStepsHidden(f.db, "new-person")).toBe(true);
  // A later profile save does not undo the hiding.
  await saveOnboarding(f.db, "new-person", { name: "New Person", cityRegion: null });
  expect(await personalFirstStepsHidden(f.db, "new-person")).toBe(true);
});

it("'Download my data' has them; deleting the account removes the answers and detaches the wish", async () => {
  await saveResume(f.db, "eve", answers);
  expect((await exported("eve")).unfinishedSetup).toMatchObject([{ goal: "giving", ministryName: "Grace Church" }]);
  expect((await exported("ana")).planWishes).toMatchObject([{ plan: "pro" }]);
  expect((await exported("ana")).unfinishedSetup).toEqual([]);
  await deleteMyAccount(f.db, "eve", new Date(), { confirm: "DELETE" }, null);
  expect(await count("onboarding_resume")).toBe(0);
  const tenant = (await f.admin.query("select tenant_id from workspaces where name = 'Grace Church'")).rows[0].tenant_id as string;
  await f.admin.query("update workspace_members set role_id = 'owner' where tenant_id = $1 and user_id = 'ben'", [tenant]);
  await deleteMyAccount(f.db, "ana", new Date(), { confirm: "DELETE" }, null);
  expect((await f.admin.query("select plan, created_by from plan_wishes")).rows).toEqual([{ plan: "pro", created_by: null }]);
});
