import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { createContact, recordConsent } from "../../src/server/contacts";
import { setContactRestriction } from "../../src/server/crm-restrictions";
import { useKeyProvider } from "../../src/server/connect-key-provider";
import { drainJobs } from "../../src/server/jobs/service";
import { autoDmActivity, changeAutoDmRule, createAutoDmRule, listAutoDmRules, previewAutoDmRule } from "../../src/server/social/auto-dm";
import { runSocialAutoDm } from "../../src/server/social/auto-dm-worker";
import { createWorkerJobPort } from "../../src/worker/jobs/execute";
import { linkConnection, schedulePost, setConnectionEnabled } from "../../src/server/social/service";
import { runSocialPublisher } from "../../src/server/social/publisher";
import { receiveSocialWebhook } from "../../src/server/social/webhook";
import { saveInboxHours } from "../../src/server/social/inbox-metadata";
import { testDatabase } from "../database";
import { CANARY, depsFor, event, newFake, noNetwork, seedPeople, signedRequest, useTestKeys } from "./social-layer-fixture";

vi.mock("server-only", () => ({}));
const provider = newFake(), deps = depsFor(provider);
let f: Awaited<ReturnType<typeof testDatabase>>, p: Awaited<ReturnType<typeof seedPeople>>, c: string, ca: string, y: string;
let spy: ReturnType<typeof noNetwork>;
const draft = (keyword: string, change: Record<string, unknown> = {}) => ({
  name: "Fixture rule", trigger: "dm", match: { mode: "word", keywords: [keyword] }, response: { text: "Here is the requested link, {{firstName}}" },
  serviceOnly: true, hours: "ignore", ...change,
});
const create = (rule: ReturnType<typeof draft>, connectionId = c) => createAutoDmRule(f.db,p.owner,p.tenant,{ connectionId,rule },deps);
const change = (id: string, body: unknown) => changeAutoDmRule(f.db,p.owner,p.tenant,id,body,deps);
const report = (id: string) => autoDmActivity(f.db,p.owner,p.tenant,id,null,deps);
const run = () => runSocialAutoDm(f.workerPool,{ fake: provider,recipientKey: Buffer.alloc(32,4),limit:20 });
async function enable(rule: ReturnType<typeof draft>, connectionId = c) {
  const { rule: row } = await create(rule, connectionId);
  const review = await change(row.id,{ action:"review",version:1 });
  return (await change(row.id,{ action:"enable",version:1,reviewToken: review.review!.token })).rule;
}
async function inbound(word: string, recipient = randomUUID(), ref = randomUUID(), extra: { id?: string; at?: Date; account?: string } = {}) {
  const id = extra.id ?? randomUUID(), at = extra.at ?? new Date(), activityRef = randomUUID(), accountRef = extra.account ?? "acc-ig-1";
  provider.autoDmEvidence.set(JSON.stringify([accountRef,ref,activityRef]), { trigger:"dm", recipientRef:recipient, at,lastInboundAt:at,
    text:word,firstName:"Synthetic sensitive name",firstInbound:true,entryKey:null,postRef:null,conversationRef:ref,targetRef:activityRef });
  provider.inboxEntries.push({ accountRef,kind:"dm",ref,title:null,preview:null,activityAt:at });
  const payload = event(id,"message.received",{ accountRef, timestamp:at.toISOString(), subjectRef:ref, activityRef,text:"webhook-private-canary" });
  expect((await receiveSocialWebhook(f.db,signedRequest(payload),"fake",deps)).status).toBe(202);
  await drainJobs(f.db,p.owner,p.tenant,"test-worker");
  return payload;
}
type ClaimedJob = { tenant_id: string; id: string; lease: string; rule_id: string };
/** Every enabled rule in this file queues a job for each message, more than one batch in all, so claim the way the worker does: batch after batch. */
async function claimFor(ruleId: string): Promise<ClaimedJob> {
  for (;;) {
    const batch: ClaimedJob[] = (await f.workerPool.query("select public.social_auto_dm_claim(20) as claim")).rows[0].claim;
    const job = batch.find((row) => row.rule_id === ruleId);
    if (job) return job;
    if (!batch.length) throw new Error("The rule's job was never claimed");
  }
}
beforeAll(async () => {
  f = await testDatabase({ migrationOwner:true }); p=await seedPeople(f,"automation"); useTestKeys(); spy=noNetwork();
  const link = async (accountRef:string) => (await linkConnection(f.db,p.owner,p.tenant,{ provider:"fake",credential:CANARY,accountRef },deps)).connection.id;
  c=await link("acc-ig-1"); ca=await link("acc-fb-2"); y=await link("acc-yt-3");
});
afterAll(async () => { expect(spy).not.toHaveBeenCalled(); spy.mockRestore(); useKeyProvider(null); await f?.close(); });

it("checks rule permissions, platform capabilities and review binding", async () => {
  const created = await create(draft("unmatched"));
  expect(created.rule.enabled).toBe(false);
  await expect(create(draft("x"),y)).rejects.toMatchObject({ details:{ code:"AUTO_DM_TRIGGER_UNAVAILABLE" } });
  await expect(create(draft("x",{trigger:"story_reply"}),ca)).rejects.toMatchObject({ details:{ code:"AUTO_DM_TRIGGER_UNAVAILABLE" } });
  const review = await change(created.rule.id,{ action:"review",version:1 });
  await expect(change(created.rule.id,{ action:"enable",version:1,reviewToken:review.review!.token+"x" })).rejects.toMatchObject({ status:409 });
  await expect(changeAutoDmRule(f.db,p.admin,p.tenant,created.rule.id,{ action:"enable",version:1,reviewToken:review.review!.token },deps)).rejects.toMatchObject({ status:409 });
  await expect(listAutoDmRules(f.db,p.viewer,p.tenant,deps)).rejects.toMatchObject({ status:404 });
  await expect(autoDmActivity(f.db,p.outsider,p.other,created.rule.id,null,deps)).rejects.toMatchObject({ status:404 });
  await expect(f.pool.query("select public.social_auto_dm_claim(1)")).rejects.toMatchObject({ code:"42501" });
  await expect(f.workerPool.query("select * from social_auto_dm_rules")).rejects.toMatchObject({ code:"42501" });
  const client=await f.pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",[p.tenant,p.member]);
    expect((await client.query("select id from social_auto_dm_rules")).rows).toEqual([]);
  } finally { await client.query("rollback"); client.release(); }
});

it("deduplicates a signed event, pins an ambiguous attempt and reconciles via the fake", async () => {
  const r=await enable(draft("keyword"));
  const delivery=await inbound("Keyword private live canary");
  await receiveSocialWebhook(f.db,signedRequest(delivery),"fake",deps);
  await drainJobs(f.db,p.owner,p.tenant,"test-worker");
  provider.ambiguousNextReply=true;
  expect(await run()).toMatchObject({ unknown:1 });
  const activity=await report(r.id);
  expect(activity.triggered).toBe(1);
  const id=activity.activity[0].id;
  await f.admin.query("update social_auto_dm_jobs set next_at=now() where id=$1",[id]);
  expect(await run()).toMatchObject({ sent:1 });
  const calls=provider.calls.filter(call=>call.key?.endsWith(id));
  expect(calls.map(call=>call.method)).toEqual(["dispatchInboxReply","reconcileInboxReply"]);
  for (const table of ["social_auto_dm_jobs","social_auto_dm_rules","social_webhook_events","audit_logs"]) {
    const { rows }=await f.admin.query(`select * from ${table}`);
    expect(JSON.stringify(rows)).not.toMatch(/private live canary|webhook-private-canary|Synthetic sensitive name/);
  }
});

it("enforces cooldown and rule daily limits across recipients", async () => {
  const r=await enable(draft("quota",{ruleDaily:1}));
  const person=randomUUID();
  await inbound("quota",person); await run();
  await inbound("quota",person); await run();
  await inbound("quota"); await run();
  const {counts}=await report(r.id);
  expect(counts).toEqual(expect.arrayContaining([expect.objectContaining({ state:"sent", count:1 }),
    expect.objectContaining({ reason:"cooldown",count:1 }),expect.objectContaining({ reason:"limit",count:1 })]));
});

it("hands off matching threads without sending and cancels disabled rules", async () => {
  const r=await enable(draft("human",{handoffUserId:p.admin}));
  const ref=randomUUID();
  await inbound("human",randomUUID(),ref);
  expect(await run()).toMatchObject({ handed_off:1 });
  expect((await f.admin.query("select assignee_id from social_inbox_items where provider_ref=$1",[ref])).rows[0]?.assignee_id).toBe(p.admin);
  await inbound("human");
  await change(r.id,{ action:"disable",version:r.version });
  expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({ state:"cancelled",count:1 })]));
});

it("uses working hours and an away template and cancels jobs on disconnect", async () => {
  const r=await enable(draft("away",{hours:"away"}),ca);
  await saveInboxHours(f.db,p.owner,p.tenant,ca,{ version:0,timezone:"UTC",hours:[],awayTemplate:"We will answer later" },deps);
  const calls=vi.spyOn(provider,"dispatchInboxReply");
  try {
    await inbound("away",randomUUID(),randomUUID(),{account:"acc-fb-2"});
    await run();
    expect(calls.mock.calls.at(-1)?.[1].text).toBe("We will answer later");
    await inbound("away",randomUUID(),randomUUID(),{account:"acc-fb-2"});
    await setConnectionEnabled(f.db,p.owner,p.tenant,ca,false,deps);
    expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({state:"cancelled",count:1})]));
  } finally { calls.mockRestore(); }
});

it("checks at dispatch and refuses promotional replies without explicit consent", async () => {
  const r=await enable(draft("promo",{ purpose:"marketing" }));
  const ref=randomUUID();
  await inbound("promo",randomUUID(),ref);
  await run();
  expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({reason:"suppressed",count:1})]));
});

it("cancels a leased promotional send when an existing consent purpose is withdrawn during provider eligibility", async () => {
  const r=await enable(draft("withdraw-race",{purpose:"marketing"}));
  const person=await createContact(f.db,p.owner,p.tenant,{name:"Fixture consent subject"});
  const consent={purpose:"marketing" as const,noticeVersion:"notice-v1" as const,source:"Fixture",evidence:"Fixture explicit decision"};
  await recordConsent(f.db,p.owner,p.tenant,person.id,{...consent,channel:"social",status:"granted"});
  const ref=randomUUID();
  await f.admin.query("insert into social_inbox_items(tenant_id,connection_id,kind,provider_ref,contact_id) values ($1,$2,'dm',$3,$4)",[p.tenant,c,ref,person.id]);
  await inbound("withdraw-race",randomUUID(),ref);
  const original=provider.inboxReplyEligibility.bind(provider), before=provider.sent.length;
  const eligibility=vi.spyOn(provider,"inboxReplyEligibility").mockImplementationOnce(async (...params) => {
    await recordConsent(f.db,p.member,p.tenant,person.id,{...consent,channel:"email",status:"withdrawn"});
    return original(...params);
  });
  try { await run(); } finally { eligibility.mockRestore(); }
  expect(provider.sent).toHaveLength(before);
  expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({state:"cancelled",reason:"suppressed",count:1})]));
});

it("sends no Auto-DM, service or promotional, to a restricted person (Art. 18), and sends again once lifted", async () => {
  const service = await enable(draft("restricted-service")), promo = await enable(draft("restricted-promo", { purpose: "marketing" }));
  const person = await createContact(f.db, p.owner, p.tenant, { name: "Fixture restricted subject" });
  await recordConsent(f.db, p.owner, p.tenant, person.id, { purpose: "marketing", noticeVersion: "notice-v1", source: "Fixture", evidence: "Fixture explicit decision", channel: "social", status: "granted" });
  const linked = async () => { const ref = randomUUID();
    await f.admin.query("insert into social_inbox_items(tenant_id,connection_id,kind,provider_ref,contact_id) values ($1,$2,'dm',$3,$4)", [p.tenant, c, ref, person.id]); return ref; };
  await setContactRestriction(f.db, p.owner, p.tenant, person.id, { restricted: true });
  const before = provider.sent.length;
  await inbound("restricted-service", randomUUID(), await linked());
  await inbound("restricted-promo", randomUUID(), await linked());
  await run();
  expect(provider.sent).toHaveLength(before);
  for (const rule of [service, promo]) expect((await report(rule.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({ reason: "suppressed", count: 1 })]));
  await setContactRestriction(f.db, p.owner, p.tenant, person.id, { restricted: false });
  await inbound("restricted-service", randomUUID(), await linked());
  await inbound("restricted-promo", randomUUID(), await linked());
  await run();
  expect(provider.sent.length).toBe(before + 2);
});

it("refuses the extended human-agent window even when the provider marks a reply eligible", async () => {
  const r=await enable(draft("extended"));
  const ref=randomUUID();
  await inbound("extended",randomUUID(),ref);
  provider.replyEligibility.set(JSON.stringify(["acc-ig-1","dm",ref]),{allowed:true,expiresAt:null,media:true,quote:true,humanAgent:true});
  const before=provider.sent.length;
  await run();
  expect(provider.sent).toHaveLength(before);
  expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({state:"skipped",reason:"ineligible",count:1})]));
});

it("sends only to an ephemeral synthetic fixture in test mode", async () => {
  const before = (await f.admin.query("select count(*)::int as n from social_auto_dm_jobs")).rows[0].n;
  const realCalls = provider.sent.length;
  const input = {platform:"instagram",rule:draft("test-send"),sample:"Test-send",testSend:true};
  expect(await previewAutoDmRule(f.db,p.owner,p.tenant,input,deps)).toMatchObject({
    result:"matched",response:"Here is the requested link, Example",testDelivery:{state:"sent_to_fake",id:expect.any(String)},
  });
  expect(await previewAutoDmRule(f.db,p.owner,p.tenant,{...input,sample:"does not match"},deps)).toMatchObject({testDelivery:null});
  await expect(previewAutoDmRule(f.db,p.viewer,p.tenant,input,deps)).rejects.toMatchObject({status:404});
  expect(provider.sent).toHaveLength(realCalls);
  expect((await f.admin.query("select count(*)::int as n from social_auto_dm_jobs")).rows[0].n).toBe(before);
});

// The per-recipient limit is a rolling 24 hours (founder, 27 Nov), so neither test depends on the time of day: 23 hours back
// crosses a calendar midnight in most time zones and is still inside the window, 25 hours back is always outside it.
it("enforces the per-recipient limit in a rolling 24 hours after the cooldown has elapsed", async () => {
  const r=await enable(draft("daily-cap",{cooldownMinutes:1,recipientDaily:1,ruleDaily:10}));
  const recipient=randomUUID();
  await inbound("daily-cap",recipient);
  await run();
  const previous=(await report(r.id)).activity[0].id;
  await f.admin.query("update social_auto_dm_jobs set first_attempt_at=now()-interval '23 hours' where id=$1",[previous]);
  await inbound("daily-cap",recipient);
  await run();
  expect((await report(r.id)).counts).toEqual(expect.arrayContaining([expect.objectContaining({state:"sent",count:1}),
    expect.objectContaining({reason:"limit",count:1})]));
});

it("sends to the same recipient again once 24 hours have passed", async () => {
  const r=await enable(draft("rolling-cap",{cooldownMinutes:1,recipientDaily:1,ruleDaily:10}));
  const recipient=randomUUID();
  await inbound("rolling-cap",recipient);
  await run();
  const previous=(await report(r.id)).activity[0].id;
  await f.admin.query("update social_auto_dm_jobs set first_attempt_at=now()-interval '25 hours' where id=$1",[previous]);
  await inbound("rolling-cap",recipient);
  await run();
  const counts=(await report(r.id)).counts;
  expect(counts).toEqual(expect.arrayContaining([expect.objectContaining({state:"sent",count:2})]));
  expect(counts).not.toEqual(expect.arrayContaining([expect.objectContaining({reason:"limit"})]));
});

it("binds a composer rule to a published delivery and sends a private reply before the public follow-through", async () => {
  const {post}=await schedulePost(f.db,p.owner,p.tenant,{connectionId:c,content:"fixture",
    scheduledFor:new Date(Date.now()+3_600_000).toISOString()},deps);
  const keyword="post-rule";
  const {rule}=await create(draft(keyword,{trigger:"comment",postId:post.id,response:{text:"The requested details",publicReply:"Check your inbox"}}));
  await expect(change(rule.id,{action:"review",version:1})).rejects.toMatchObject({status:409});
  await f.admin.query("update social_posts set scheduled_for=now()-interval '1 second',next_attempt_at=now()-interval '1 second' where id=$1",[post.id]);
  expect(await runSocialPublisher(f.workerPool,()=>provider)).toMatchObject({published:1});
  const {rows:[published]}=await f.admin.query("select provider_post_ref from social_posts where id=$1",[post.id]);
  const review=await change(rule.id,{action:"review",version:1});
  await change(rule.id,{action:"enable",version:1,reviewToken:review.review!.token});
  const activityRef=randomUUID(), at=new Date(), ref="native-comment-post";
  provider.autoDmEvidence.set(JSON.stringify(["acc-ig-1",ref,activityRef]),{
    trigger:"comment",recipientRef:randomUUID(),at,lastInboundAt:at,text:keyword,firstName:null,firstInbound:false,
    entryKey:null,postRef:ref,conversationRef:null,targetRef:activityRef,
  });
  provider.inboxEntries.push({accountRef:"acc-ig-1",kind:"comment",ref,title:null,preview:null,activityAt:at});
  provider.inboxMessages.set(JSON.stringify(["acc-ig-1","comment",ref]),[
    {ref:activityRef,direction:"incoming",text:keyword,at,attachments:[],canReply:true},
  ]);
  const payload=event(randomUUID(),"comment.received",{timestamp:at.toISOString(),subjectRef:ref,activityRef,publishedPostRef:published.provider_post_ref});
  expect((await receiveSocialWebhook(f.db,signedRequest(payload),"fake",deps)).status).toBe(202);
  await drainJobs(f.db,p.owner,p.tenant,"test-worker");
  const sent=vi.spyOn(provider,"dispatchInboxReply");
  try {
    expect(await run()).toMatchObject({sent:1});
    expect(await run()).toMatchObject({sent:1});
    expect(sent.mock.calls.map(call=>[call[1].mode,call[1].text])).toEqual([["private","The requested details"],["comment","Check your inbox"]]);
  } finally { sent.mockRestore(); }
  expect((await report(rule.id)).activity.map(job=>job.step)).toEqual(["public","primary"]);
});

it("refuses a worker-supplied conversation that is not the signed event subject", async () => {
  const r=await enable(draft("subject-bind"));
  const ref=randomUUID();
  await inbound("subject-bind",randomUUID(),ref);
  const job=await claimFor(r.id);
  const hex=(ch:string)=>ch.repeat(64);
  const begin=(conversation:string|null)=>f.workerPool.query("select public.social_auto_dm_begin($1,$2,$3,$4,$5,$6,0,'rule',$7) as state",
    [job.tenant_id,job.id,job.lease,hex("a"),conversation,new Date(Date.now()+60_000),hex("b")]);
  expect((await begin(randomUUID())).rows[0].state).toBe("ineligible");
  expect((await begin(null)).rows[0].state).toBe("ineligible");
  const { rows:[after] }=await f.admin.query("select state,attempts from social_auto_dm_jobs where id=$1",[job.id]);
  expect(after).toMatchObject({ state:"leased",attempts:0 });
  await f.workerPool.query("select public.social_auto_dm_finish($1,$2,$3,'skipped','ineligible',null,0,null,null)",[job.tenant_id,job.id,job.lease]);
});

it("rejects rules whose limits are missing, null or out of bounds", async () => {
  const insert=(rule:Record<string,unknown>)=>f.admin.query("insert into social_auto_dm_rules(tenant_id,connection_id,rule) values ($1,$2,$3)",[p.tenant,c,JSON.stringify(rule)]);
  const ok={ cooldownMinutes:60,recipientDaily:1,ruleDaily:10 };
  await insert(ok);
  for (const bad of [{ ...ok,ruleDaily:undefined },{ ...ok,cooldownMinutes:null },{ ...ok,recipientDaily:"3" },{ ...ok,ruleDaily:0 },
    { ...ok,recipientDaily:6 },{ ...ok,cooldownMinutes:1.5 },{ ...ok,ruleDaily:501 },{}]) {
    await expect(insert(bad)).rejects.toMatchObject({ code:"23514" });
  }
});

it("claims what is due as a job from the shared job list, once per scheduled time", async () => {
  await enable(draft("jobword"));
  await inbound("jobword");
  const bindings = { HARVEST_ENV: "local", HARVEST_SOCIAL_PUBLISHER: "test", HARVEST_SOCIAL_AUTO_DM_KEY: "04".repeat(32), WORKER_HYPERDRIVE: { connectionString: f.workerURL } };
  const dispatch = { job: "social_auto_dm" as const, scheduledTime: Date.UTC(2026, 11, 26, 12, 5) };
  const queued = async () => (await f.admin.query("select count(*)::int as n from social_auto_dm_jobs where state='queued'")).rows[0].n as number;
  // Closed by its constant, and without its own key, until both are given.
  await expect(createWorkerJobPort(bindings).run(dispatch)).rejects.toThrow("WORKER_JOB_DISABLED");
  await expect(createWorkerJobPort({ ...bindings, HARVEST_SOCIAL_AUTO_DM_KEY: undefined }, { allowed: () => true }).run(dispatch)).rejects.toThrow("WORKER_JOB_DISABLED");
  await expect(createWorkerJobPort({ ...bindings, HARVEST_SOCIAL_PUBLISHER: undefined }, { allowed: () => true }).run(dispatch)).rejects.toThrow("WORKER_FAKE_PROVIDER_REQUIRED");
  const before = await queued();
  expect(before).toBeGreaterThan(0);
  const jobs = createWorkerJobPort(bindings, { allowed: () => true });
  expect(await jobs.run(dispatch)).toBe("done");
  expect(await queued()).toBeLessThan(before);
  expect(await jobs.run(dispatch)).toBe("duplicate");
});

it("enforces forced RLS, least-privilege grants, and cross-tenant isolation on social_auto_dm_opt_outs (0433)", async () => {
  const { rows: [rls] } = await f.admin.query(
    "select relrowsecurity, relforcerowsecurity from pg_class where oid = 'public.social_auto_dm_opt_outs'::regclass",
  );
  expect(rls).toEqual({ relrowsecurity: true, relforcerowsecurity: true });

  const { rows: [pub] } = await f.admin.query(
    "select has_table_privilege('public', 'public.social_auto_dm_opt_outs', 'SELECT') as s, has_table_privilege('public', 'public.social_auto_dm_opt_outs', 'INSERT') as i, has_table_privilege('public', 'public.social_auto_dm_opt_outs', 'UPDATE') as u, has_table_privilege('public', 'public.social_auto_dm_opt_outs', 'DELETE') as d",
  );
  expect(pub).toEqual({ s: false, i: false, u: false, d: false });

  const hash = "e".repeat(64);
  expect((await f.workerPool.query("select public.social_auto_dm_opt_out($1, $2, $3) as added", [p.tenant, c, hash])).rows[0].added).toBe(true);

  const client = await f.pool.connect();
  try {
    // Owner with social:auto_dm in the owning tenant can SELECT its row.
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.tenant, p.owner]);
    expect((await client.query("select recipient_hash from public.social_auto_dm_opt_outs")).rows.map((r) => r.recipient_hash)).toContain(hash);
    await client.query("rollback");

    // Member without social:auto_dm sees no rows.
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.tenant, p.member]);
    expect((await client.query("select recipient_hash from public.social_auto_dm_opt_outs")).rows).toEqual([]);
    await client.query("rollback");

    // Outsider in another tenant cannot see this tenant's rows.
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.other, p.outsider]);
    expect((await client.query("select recipient_hash from public.social_auto_dm_opt_outs where recipient_hash = $1", [hash])).rows).toEqual([]);
    await client.query("rollback");

    // harvest_app cannot INSERT, UPDATE, or DELETE on social_auto_dm_opt_outs.
    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.tenant, p.owner]);
    await expect(client.query("insert into public.social_auto_dm_opt_outs (tenant_id, connection_id, recipient_hash) values ($1, $2, $3)", [p.tenant, c, "f".repeat(64)])).rejects.toMatchObject({ code: "42501" });
    await client.query("rollback");

    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.tenant, p.owner]);
    await expect(client.query("update public.social_auto_dm_opt_outs set created_at = now() where recipient_hash = $1", [hash])).rejects.toMatchObject({ code: "42501" });
    await client.query("rollback");

    await client.query("begin");
    await client.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [p.tenant, p.owner]);
    await expect(client.query("delete from public.social_auto_dm_opt_outs where recipient_hash = $1", [hash])).rejects.toMatchObject({ code: "42501" });
    await client.query("rollback");
  } finally {
    await client.query("rollback").catch(() => {});
    client.release();
  }
});

it("validates hashes, is idempotent, and denies harvest_app on social_auto_dm_opt_out (0433)", async () => {
  const valid = "1".repeat(64);
  // harvest_app is denied EXECUTE.
  await expect(f.pool.query("select public.social_auto_dm_opt_out($1, $2, $3)", [p.tenant, c, valid])).rejects.toMatchObject({ code: "42501" });
  // PUBLIC is denied EXECUTE.
  const { rows: [pubExec] } = await f.admin.query(
    "select has_function_privilege('public', 'public.social_auto_dm_opt_out(uuid, uuid, text)', 'EXECUTE') as allowed",
  );
  expect(pubExec.allowed).toBe(false);

  // Invalid hashes are rejected (non-hex, short, uppercase, null).
  for (const bad of ["not-a-hash", "g".repeat(64), "a".repeat(63), "A".repeat(64), null]) {
    await expect(f.workerPool.query("select public.social_auto_dm_opt_out($1, $2, $3)", [p.tenant, c, bad])).rejects.toThrow("invalid auto-dm opt-out");
  }

  // Idempotent: first insert returns true, second returns false.
  expect((await f.workerPool.query("select public.social_auto_dm_opt_out($1, $2, $3) as added", [p.tenant, c, valid])).rows[0].added).toBe(true);
  expect((await f.workerPool.query("select public.social_auto_dm_opt_out($1, $2, $3) as added", [p.tenant, c, valid])).rows[0].added).toBe(false);
});

it("serializes concurrent social_auto_dm_opt_out and social_auto_dm_begin via advisory lock 713 on two connections (0433)", async () => {
  const r = await enable(draft("optout-race"));
  const ref = randomUUID();
  await inbound("optout-race", randomUUID(), ref);
  const job = await claimFor(r.id);

  const recipientHash = "c".repeat(64);
  const eventKey = "d".repeat(64);
  const optOutClient = new Client({ connectionString: f.workerURL });
  const beginClient = new Client({ connectionString: f.workerURL });
  let beginPromise: Promise<unknown> | undefined;
  try {
    await Promise.all([optOutClient.connect(), beginClient.connect()]);
    const beginPid = (await beginClient.query("select pg_backend_pid() as pid")).rows[0].pid as number;

    // Connection A acquires advisory lock 713 and inserts the opt-out without committing yet.
    await optOutClient.query("begin");
    expect((await optOutClient.query("select public.social_auto_dm_opt_out($1, $2, $3) as added", [job.tenant_id, c, recipientHash])).rows[0].added).toBe(true);

    // Connection B calls social_auto_dm_begin and must block on the same advisory lock.
    await beginClient.query("begin");
    const pendingBegin = beginClient.query(
      "select public.social_auto_dm_begin($1, $2, $3, $4, $5, $6, 0, 'rule', $7) as state",
      [job.tenant_id, job.id, job.lease, recipientHash, ref, new Date(Date.now() + 60_000), eventKey],
    );
    beginPromise = pendingBegin;

    // Wait deterministically until Connection B is visibly blocked on the advisory lock.
    let waiting = false;
    const deadline = Date.now() + 5_000;
    while (Date.now() < deadline) {
      const { rows: [activity] } = await f.admin.query(
        "select wait_event_type, wait_event from pg_stat_activity where pid = $1",
        [beginPid],
      );
      if (activity?.wait_event_type === "Lock" && activity?.wait_event === "advisory") {
        waiting = true;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    expect(waiting).toBe(true);

    // Once Connection A commits, Connection B unblocks and observes the committed opt-out.
    await optOutClient.query("commit");
    const beginResult = await pendingBegin;
    expect(beginResult.rows[0].state).toBe("suppressed");
    await beginClient.query("commit");
  } finally {
    await optOutClient.query("rollback").catch(() => {});
    if (beginPromise) await beginPromise.catch(() => {});
    await beginClient.query("rollback").catch(() => {});
    await Promise.all([optOutClient.end().catch(() => {}), beginClient.end().catch(() => {})]);
    await f.workerPool.query("select public.social_auto_dm_finish($1, $2, $3, 'cancelled', 'suppressed', null, 0, null, null)", [job.tenant_id, job.id, job.lease]).catch(() => {});
  }
});
