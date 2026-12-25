import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import {
  crmTasks, files, socialApprovalNotices, socialApprovals, socialApprovalSettings, socialAutoDmRules, socialConnections, socialDrafts,
  socialInboxHours, socialInboxItemLabels, socialInboxItems, socialInboxLabels, socialInboxNotes, socialInboxReplies, socialInboxSavedReplies, socialPosts,
} from "@/db/schema";
import { SOCIAL_TEST_CREDENTIAL, socialRouteDeps, socialTestAccountRef } from "@/server/social-publish-gate";
import { requestApproval } from "@/server/social/approvals";
import { createAutoDmRule } from "@/server/social/auto-dm";
import { changeDraft, saveDraft } from "@/server/social/drafts";
import { listInbox } from "@/server/social/inbox-read";
import { linkConnection } from "@/server/social/service";
import { useTestKeys as installTestKeys } from "../../integration/social-layer-fixture";
import { areaCases, permit, type MatrixCase, type MatrixFixture } from "./cases";
import type { Actor } from "./fixture";
import { createSocialUpload } from "@/server/files/social-upload";

const rule = { name: "Synthetic matrix rule", trigger: "dm", match: { mode: "word", keywords: ["matrix"] },
  response: { text: "Synthetic reply, {{firstName}}" }, serviceOnly: true, hours: "ignore" };
const hours = { version: 0, timezone: "UTC", hours: [{ day: 1, start: "09:00", end: "16:00" }], awayTemplate: "Synthetic away" };
const later = () => ({ kind: "time", scheduledFor: new Date(Date.now() + 3_600_000).toISOString(), timezone: "UTC" });
const inboxTables = [socialInboxItems, socialInboxNotes, socialInboxLabels, socialInboxItemLabels, socialInboxReplies, crmTasks] as const;

export async function seedSocialOps(fixture: MatrixFixture) {
  installTestKeys();
  const { db, people } = fixture;
  const deps = socialRouteDeps();
  const link = async (user: string, tenant: string, platform: string) => (await linkConnection(db, user, tenant,
    { provider: "fake", accountRef: socialTestAccountRef(platform), credential: SOCIAL_TEST_CREDENTIAL }, deps)).connection.id;
  const own = await link(people.owner, people.tenant, "instagram");
  const other = await link(people.outsider, people.other, "facebook");
  const item = (await listInbox(db, people.owner, people.tenant, {}, deps)).items[0].id as string;
  const otherItem = (await listInbox(db, people.outsider, people.other, {}, deps)).items[0].id as string;
  const ruleId = (await createAutoDmRule(db, people.owner, people.tenant, { connectionId: own, rule }, deps)).rule.id as string;
  const otherRule = (await createAutoDmRule(db, people.outsider, people.other, { connectionId: other, rule }, deps)).rule.id as string;
  const text = await link(people.owner, people.tenant, "bluesky");
  return { own, other, item, otherItem, ruleId, otherRule, text };
}

type Records = Awaited<ReturnType<typeof seedSocialOps>>;
const ids = (_: MatrixFixture, records: Records) => ({
  params: { connectionId: records.own, itemId: records.item, ruleId: records.ruleId, path: "accounts" },
  excluded: [records.other, records.otherItem, records.otherRule],
});
const withBody = (body: unknown) => (fixture: MatrixFixture, records: Records) => ({ ...ids(fixture, records), body });
/** The item's current version, read as the owner, so each permitted change applies to the latest row. */
const itemVersion = async ({ db, people }: MatrixFixture, item: string) =>
  ((await listInbox(db, people.owner, people.tenant, {}, socialRouteDeps())).items as { id: string; version: number }[]).find(({ id }) => id === item)!.version;
const onItem = (body: (version: number) => unknown) => async (fixture: MatrixFixture, records: Records) =>
  ({ ...ids(fixture, records), body: body(await itemVersion(fixture, records.item)) });
const foreignItem = (records: Records) => ({ foreign: { itemId: records.otherItem }, missing: { itemId: randomUUID() } });
const foreignRule = (records: Records) => ({ foreign: { ruleId: records.otherRule }, missing: { ruleId: randomUUID() } });

const inbox = permit("social:inbox", 404);
const reply = permit("social:reply", 404);
const saved = permit("social:saved_replies", 404);
const autoDm = permit("social:auto_dm", 404);
const approvals = permit("social:approvals", 404);
const media = permit("social:schedule", 404);
/** The legacy post endpoints and the ads proxy stay hard-off: every caller, owners included, receives the neutral 404. */
const off = { staff: [], grants: ["social"], denied: 404 } as const;

const ads: MatrixCase<Records>[] = (["GET", "POST", "PATCH", "DELETE"] as const).map((method) => (
    { path: "/ads/[...path]", method, ...off, signedOut: 404, tables: [socialConnections], prepare: (fixture: MatrixFixture, records: Records) => ({ ...ids(fixture, records), body: method === "GET" ? undefined : {} }) }) as MatrixCase<Records>);

/** Whether the caller holds the row's capability (a staff role or a matching collaborator grant). */
function granted(access: ReturnType<typeof permit>, actor: Actor) {
  return Boolean(actor.cookie) && ((access.staff as readonly string[]).includes(actor.label)
    || (access.grants?.[0] === actor.area && Boolean(actor.level) && (access.grants?.slice(1) as readonly string[]).includes(actor.level!)));
}
let approval: string | undefined;
/** One pending approval the notices refer to. */
async function approvalFor({ db, people }: MatrixFixture, records: Records) {
  if (approval) return approval;
  const deps = socialRouteDeps();
  const { draft } = await saveDraft(db, people.owner, people.tenant, { type: "post", content: "Synthetic notice", connectionIds: [records.text] }, deps);
  const { draft: planned } = await changeDraft(db, people.owner, people.tenant, draft.id, { action: "schedule", version: draft.version, target: later() }, deps);
  approval = (await requestApproval(db, people.owner, people.tenant, { draftId: planned.id }, deps)).approval.id as string;
  return approval;
}
/** A pending upload made by the caller when they may upload, otherwise by the owner: only the uploader signs and confirms parts. */
async function socialUpload(fixture: MatrixFixture, records: Records, actor: Actor) {
  const user = granted(media, actor) ? actor.user! : fixture.people.owner;
  // Stay inside the ministry's limit on unfinished uploads.
  await fixture.admin.query("DELETE FROM files WHERE tenant_id = $1 AND social_upload AND status = 'pending'", [fixture.people.tenant]);
  const { file } = await createSocialUpload(fixture.db, user, fixture.people.tenant,
    { name: "synthetic.png", size: 1024, checksum: "a".repeat(64), mime: "image/png" }, socialRouteDeps()) as unknown as { file: { id: string } };
  return { ...ids(fixture, records), params: { ...ids(fixture, records).params, fileId: file.id } };
}

export const socialOpsCases = areaCases<Records>("/social", ads).concat(areaCases<Records>("/social", [
  { path: "/posts", method: "GET", ...off, prepare: ids },
  { path: "/posts", method: "POST", ...off, tables: [socialPosts], prepare: withBody({ content: "Synthetic", connectionIds: [] }) },
  { path: "/posts/[postId]", method: "GET", ...off, prepare: (fixture, records) => ({ ...ids(fixture, records), params: { postId: randomUUID() } }) },
  { path: "/posts/[postId]", method: "PATCH", ...off, tables: [socialPosts], prepare: (fixture, records) => ({ ...ids(fixture, records), params: { postId: randomUUID() }, body: { retry: true } }) },
  { path: "/posts/[postId]", method: "DELETE", ...off, tables: [socialPosts], prepare: (fixture, records) => ({ ...ids(fixture, records), params: { postId: randomUUID() } }) },
  // Analytics answer the permitted caller's range check; the summary reads the dashboard.
  { path: "/analytics", method: "GET", ...permit("social:analytics", 404), prepare: (fixture, records) => ({ ...ids(fixture, records), query: new URLSearchParams({ from: "2026-03-01", to: "2026-03-30" }) }) },
  { path: "/analytics/posts/[postId]", method: "GET", ...permit("social:analytics", 404), status: 404,
    prepare: (fixture, records) => ({ ...ids(fixture, records), params: { postId: randomUUID() }, query: new URLSearchParams({ from: "2026-03-01", to: "2026-03-30" }) }) },
  { path: "/summary", method: "GET", ...permit("social:analytics", 404), prepare: ids },
  // Linked accounts.
  { path: "/connections", method: "GET", ...permit("social:connect", 403), prepare: ids, verify: (text, records) => expect(text).toContain(records.own) },
  { path: "/connections", method: "POST", ...permit("social:connect", 403), status: 201, tables: [socialConnections],
    prepare: async (fixture, records) => {
      // One account links to one ministry, so remove the previous caller's link first.
      await fixture.admin.query("DELETE FROM social_connections WHERE tenant_id = $1 AND external_account_ref = $2", [fixture.people.tenant, socialTestAccountRef("tiktok")]);
      return { ...ids(fixture, records), body: { provider: "fake", accountRef: socialTestAccountRef("tiktok"), credential: SOCIAL_TEST_CREDENTIAL } };
    } },
  { path: "/connections/[connectionId]", method: "PATCH", ...permit("social:connect", 403), tables: [socialConnections], prepare: withBody({ enabled: true }) },
  { path: "/connections/[connectionId]", method: "GET", ...permit("social:connect", 403), prepare: ids },
  { path: "/connections/[connectionId]", method: "DELETE", ...permit("social:connect", 403), tables: [socialConnections],
    prepare: async (fixture, records) => {
      // A removal cannot be repeated, so every caller gets an account of its own to remove.
      await fixture.admin.query("DELETE FROM social_connections WHERE tenant_id = $1 AND external_account_ref = $2", [fixture.people.tenant, socialTestAccountRef("youtube")]);
      const { connection } = await linkConnection(fixture.db, fixture.people.owner, fixture.people.tenant,
        { provider: "fake", accountRef: socialTestAccountRef("youtube"), credential: SOCIAL_TEST_CREDENTIAL }, socialRouteDeps());
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, connectionId: connection.id } };
    } },
  // Inbox.
  { path: "/inbox", method: "POST", ...inbox, tables: inboxTables, prepare: withBody({}), verify: (text, records) => expect(text).toContain(records.item) },
  { path: "/inbox/sidebar", method: "GET", ...inbox, prepare: ids },
  { path: "/inbox/metadata", method: "POST", ...inbox, tables: inboxTables, prepare: withBody({ status: "open" }) },
  { path: "/inbox/accounts/[connectionId]/hours", method: "GET", ...inbox, prepare: ids },
  { path: "/inbox/accounts/[connectionId]/hours", method: "PATCH", ...inbox, tables: [socialInboxHours],
    prepare: async (fixture, records) => {
      const { rows } = await fixture.admin.query("SELECT coalesce(max(version), 0) AS version FROM social_inbox_hours WHERE connection_id = $1", [records.own]);
      return { ...ids(fixture, records), body: { ...hours, version: Number(rows[0].version) } };
    } },
  { path: "/inbox/labels", method: "POST", ...inbox, tables: inboxTables, prepare: () => ({ body: { action: "create", name: `Matrix ${randomUUID().slice(0, 8)}` } }) },
  { path: "/inbox/bulk", method: "POST", ...inbox, tables: inboxTables,
    prepare: onItem((version) => ({ change: { action: "star", value: true }, items: [{ id: "00000000-0000-4000-8000-000000000000", version }] })) },
  { path: "/inbox/items/[itemId]", method: "PATCH", ...inbox, tables: inboxTables, prepare: onItem((version) => ({ version, change: { action: "star", value: true } })) },
  { path: "/inbox/items/[itemId]/conversation", method: "GET", ...inbox, prepare: ids, foreign: foreignItem },
  { path: "/inbox/items/[itemId]/notes", method: "GET", ...inbox, prepare: ids, foreign: foreignItem },
  { path: "/inbox/items/[itemId]/notes", method: "POST", ...inbox, tables: inboxTables,
    prepare: onItem((itemVersion) => ({ action: "create", itemVersion, note: "Synthetic matrix note" })) },
  // A follow-up task needs the inbox and Office Tasks at manage.
  { path: "/inbox/items/[itemId]/follow-up", method: "POST", ...inbox, additionalGrant: "tasks", status: 201, tables: inboxTables,
    prepare: onItem((version) => ({ version, task: { title: "Synthetic follow-up" } })) },
  { path: "/inbox/items/[itemId]/reply-eligibility", method: "POST", ...reply, tables: inboxTables, prepare: withBody({ mode: "message" }) },
  { path: "/inbox/saved-replies", method: "GET", ...saved, prepare: ids },
  { path: "/inbox/saved-replies", method: "POST", ...saved, tables: [socialInboxSavedReplies],
    prepare: withBody({ action: "create", name: `Matrix ${randomUUID().slice(0, 8)}`, template: "Synthetic {{name}}" }) },
  // Auto-DM rules.
  { path: "/auto-dm", method: "GET", ...autoDm, prepare: ids, verify: (text, records) => expect(text).toContain(records.ruleId) },
  { path: "/auto-dm", method: "POST", ...autoDm, status: 201, tables: [socialAutoDmRules],
    prepare: (fixture, records) => ({ ...ids(fixture, records), body: { connectionId: records.own, rule: { ...rule, name: `Matrix ${randomUUID().slice(0, 8)}` } } }) },
  { path: "/auto-dm/preview", method: "POST", ...autoDm, tables: [socialAutoDmRules],
    prepare: (fixture, records) => ({ ...ids(fixture, records), body: { platform: "instagram", rule, sample: "matrix" } }) },
  { path: "/auto-dm/[ruleId]", method: "GET", ...autoDm, prepare: ids, foreign: foreignRule },
  { path: "/auto-dm/[ruleId]", method: "PATCH", ...autoDm, tables: [socialAutoDmRules], prepare: withBody({ action: "review", version: 1 }) },
  { path: "/inbox/items/[itemId]/conversation", method: "POST", ...inbox, tables: inboxTables, prepare: withBody({}) },
  // Reply delivery stays hard-off outside the synthetic worker suite, so every caller receives the neutral 404 and nothing is queued.
  { path: "/inbox/items/[itemId]/replies", method: "POST", ...off, tables: inboxTables,
    prepare: withBody({ id: randomUUID(), mode: "message", text: "Synthetic matrix reply" }) },
  // Approvals and notices.
  { path: "/approvals", method: "GET", ...approvals, prepare: ids },
  { path: "/approvals", method: "POST", ...approvals, status: 201, tables: [socialApprovals, socialDrafts, socialPosts],
    prepare: async (fixture, records) => {
      const { db, people } = fixture, deps = socialRouteDeps();
      const { draft } = await saveDraft(db, people.owner, people.tenant, { type: "post", content: "Synthetic approval", connectionIds: [records.text] }, deps);
      const { draft: planned } = await changeDraft(db, people.owner, people.tenant, draft.id, { action: "schedule", version: draft.version, target: later() }, deps);
      return { ...ids(fixture, records), body: { draftId: planned.id } };
    } },
  { path: "/approvals/[approvalId]", method: "PATCH", ...approvals, tables: [socialApprovals, socialDrafts, socialPosts],
    prepare: async (fixture, records) => {
      const { db, people } = fixture, deps = socialRouteDeps();
      const { draft } = await saveDraft(db, people.owner, people.tenant, { type: "post", content: "Synthetic approval", connectionIds: [records.text] }, deps);
      const { draft: planned } = await changeDraft(db, people.owner, people.tenant, draft.id, { action: "schedule", version: draft.version, target: later() }, deps);
      const { approval } = await requestApproval(db, people.owner, people.tenant, { draftId: planned.id }, deps);
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, approvalId: approval.id }, body: { decision: "approve", version: approval.version } };
    } },
  { path: "/approvals/notices", method: "GET", ...approvals, prepare: ids },
  { path: "/approvals/settings", method: "GET", ...approvals, prepare: ids },
  { path: "/approvals/waiting", method: "GET", ...approvals, prepare: ids },
  { path: "/approvals/settings", method: "PUT", ...permit("social:approvals_settings", 404), tables: [socialApprovalSettings, socialApprovalNotices],
    prepare: async (fixture, records) => {
      const { rows } = await fixture.admin.query("SELECT coalesce(max(version), 0) AS version FROM social_approval_settings WHERE tenant_id = $1", [fixture.people.tenant]);
      return { ...ids(fixture, records), body: { mode: "off", selfApproval: "owner_only", version: Number(rows[0].version) } };
    } },
  // A notice is addressed to one person: the recipient marks it read, everyone else receives the neutral 404.
  { path: "/approvals/notices/[noticeId]", method: "PATCH", ...approvals, tables: [socialApprovalNotices],
    prepare: async (fixture, records, actor) => {
      const recipient = granted(approvals, actor) ? actor.user! : fixture.people.owner;
      const { rows: [notice] } = await fixture.admin.query(
        "INSERT INTO social_approval_notices (tenant_id, recipient_user_id, approval_id, kind) VALUES ($1, $2, $3, 'requested') RETURNING id",
        [fixture.people.tenant, recipient, await approvalFor(fixture, records)]);
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, noticeId: String(notice.id) } };
    } },
  // A reply receipt is the sender's own: another reply manager receives the neutral 404.
  { path: "/inbox/items/[itemId]/replies/[replyId]", method: "GET", ...reply,
    prepare: async (fixture, records, actor) => {
      const sender = granted(reply, actor) ? actor.user! : fixture.people.owner, replyId = randomUUID();
      await fixture.admin.query(`INSERT INTO social_inbox_replies (tenant_id, id, item_id, actor_id, connection_version, mode, fingerprint)
        SELECT $1, $2, $3, $4, c.version, 'message', $5 FROM social_inbox_items i
        JOIN social_connections c ON c.tenant_id = i.tenant_id AND c.id = i.connection_id WHERE i.id = $3`, [fixture.people.tenant, replyId, records.item, sender, `synthetic:${"a".repeat(64)}`]);
      return { ...ids(fixture, records), params: { ...ids(fixture, records).params, replyId } };
    } },
  { path: "/media/[fileId]/parts", method: "POST", ...media, tables: [files], prepare: async (fixture, records, actor) => ({ ...await socialUpload(fixture, records, actor), body: {} }) },
  // Without a media inspector outside the upload worker, the uploader's confirmation stops at 409; everyone else receives the neutral 404.
  { path: "/media/[fileId]/confirm", method: "POST", ...media, status: 409, tables: [files], prepare: async (fixture, records, actor) => ({ ...await socialUpload(fixture, records, actor), body: { parts: [] } }) },
  // Media uploads.
  { path: "/media", method: "GET", ...media, prepare: ids },
  { path: "/media", method: "POST", ...media, status: 201, tables: [files],
    prepare: withBody({ name: "synthetic.png", size: 1024, checksum: "a".repeat(64), mime: "image/png" }) },
]));

/** Social and Office Tasks at manage: the only collaborator who can turn an inbox item into a task. */
export const socialOpsCollaborators = [{
  label: "collaborator with Social and Tasks manage", user: "matrix-social-and-tasks", area: "social" as const, level: "manage" as const, extraGrants: { tasks: "manage" as const },
}];
