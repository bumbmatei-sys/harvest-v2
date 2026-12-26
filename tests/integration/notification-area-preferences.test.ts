import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { notificationAreaKeys, users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createTask } from "../../src/server/crm-tasks";
import { createCommunity } from "../../src/server/communities";
import { listNotifications, notifyApplicant } from "../../src/server/community-notifications";
import { notify } from "../../src/server/docs-notify";
import { getNotificationAreaPreferences, updateNotificationAreaPreferences } from "../../src/server/notification-area-preferences";
import { withTenant, withUser } from "../../src/server/tenancy";
import { createLegacyWorkspace } from "../helpers/legacy-workspace";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let a: string, b: string;
const [owner, member, peer] = ["owner", "member", "peer"].map((id) => `area-${id}`);
const email = (id: string) => `${id}@example.invalid`;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, member, peer].map((id) => ({ id, name: id, email: email(id) })));
  a = (await createWorkspace(f.db, owner, "Synthetic ministry A")).tenantId;
  b = (await createLegacyWorkspace(f.db, owner, "Synthetic ministry B")).tenantId;
  await putMember(f.db, owner, a, email(member), "member");
  await putMember(f.db, owner, a, email(peer), "member");
  await putMember(f.db, owner, b, email(member), "member");
}, 120_000);
afterAll(async () => { await f?.close(); });

it("defaults to on and isolates switches by person and ministry", async () => {
  const defaults = Object.fromEntries(notificationAreaKeys.map((area) => [area, true]));
  expect(await getNotificationAreaPreferences(f.db, member, a)).toEqual({ preferences: defaults });
  expect(await updateNotificationAreaPreferences(f.db, member, a, { taskAssignments: false, office: false }))
    .toEqual({ preferences: { ...defaults, taskAssignments: false, office: false } });
  expect(await getNotificationAreaPreferences(f.db, member, b)).toEqual({ preferences: defaults });
  expect(await getNotificationAreaPreferences(f.db, peer, a)).toEqual({ preferences: defaults });
  await expect(getNotificationAreaPreferences(f.db, peer, b)).rejects.toMatchObject({ status: 403 });
  expect(() => updateNotificationAreaPreferences(f.db, member, a, { taskAssignments: false, person: peer })).toThrow();
});

it("suppresses task assignments and Office notices only for the opted-out recipient", async () => {
  await updateNotificationAreaPreferences(f.db, member, a, { taskAssignments: false, office: false });
  const muted = await createTask(f.db, owner, a, { title: "Synthetic muted task", assigneeUserId: member });
  const visible = await createTask(f.db, owner, a, { title: "Synthetic visible task", assigneeUserId: peer });
  const other = await createTask(f.db, owner, b, { title: "Synthetic other ministry", assigneeUserId: member });
  expect((await f.admin.query("select task_id from crm_notifications where task_id=any($1) order by task_id",
    [[muted.id, visible.id, other.id]])).rows.map(({ task_id }) => task_id)).toEqual([visible.id, other.id].sort());

  const { rows: [doc] } = await f.admin.query("insert into docs(tenant_id,title,owner_id,visibility) values($1,'Synthetic doc',$2,'ministry') returning id", [a, owner]);
  await withTenant(f.db, owner, a, "docs:read", (tx) => notify(tx, a, owner, [member, peer], "shared", doc.id, null, null));
  expect((await f.admin.query("select user_id from doc_notifications where doc_id=$1", [doc.id])).rows).toEqual([{ user_id: peer }]);
});

it("skips creating community notices for an opted-out recipient", async () => {
  const slug = "synthetic-area-preferences";
  const { id } = await createCommunity(f.db, owner, a, { slug, name: "Synthetic preferences club" });
  await f.admin.query("update communities set status='published' where id=$1", [id]);
  await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,status) values($1,$2,$3,'active')", [a, id, member]);
  await f.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant')", [a, member, id]);
  await updateNotificationAreaPreferences(f.db, member, a, { communities: false });
  await f.admin.query(`insert into community_notifications(tenant_id,community_id,recipient_id,kind,target_type,target_id,actor_id)
    values($1,$2,$3,'reply','post',$4,$5)`, [a, id, member, randomUUID(), owner]);
  expect(await listNotifications(f.db, member, slug)).toEqual({ items: [], unread: 0 });
  expect((await f.admin.query("select in_app from community_notifications where community_id=$1", [id])).rows)
    .toEqual([]);
  await f.workerPool.query("select public.community_email_enqueue(200)");
  expect((await f.admin.query("select count(*)::int n from community_email_deliveries where community_id=$1 and recipient_id=$2", [id, member])).rows)
    .toEqual([{ n: 0 }]);
  // The answer to their own request to join is always told, whatever the switch says.
  await withTenant(f.db, owner, a, "workspace:read", (tx) =>
    notifyApplicant(tx, a, id, member, owner, randomUUID(), "approved"));
  expect((await f.admin.query("select kind from community_notifications where community_id=$1", [id])).rows)
    .toEqual([{ kind: "application" }]);

  const other = await createCommunity(f.db, owner, b, { slug: "synthetic-area-other", name: "Synthetic other club" });
  await f.admin.query("update communities set status='published' where id=$1", [other.id]);
  await withTenant(f.db, owner, b, "workspace:read", (tx) =>
    notifyApplicant(tx, b, other.id, member, owner, randomUUID(), "approved"));
  await f.workerPool.query("select public.community_email_enqueue(200)");
  expect((await f.admin.query("select count(*)::int n from community_email_deliveries where community_id=$1 and recipient_id=$2",
    [other.id, member])).rows).toEqual([{ n: 1 }]);
  await updateNotificationAreaPreferences(f.db, member, a, { communities: true });
  // Switching the area back on brings nothing back: only the answer that was told is there.
  expect((await listNotifications(f.db, member, slug)).items.map((item) => item.kind)).toEqual(["application"]);
});

it("keeps the producer lookup private and lets account erasure remove the person's switches", async () => {
  await updateNotificationAreaPreferences(f.db, member, a, { office: false });
  await updateNotificationAreaPreferences(f.db, member, b, { volunteers: false });
  await updateNotificationAreaPreferences(f.db, peer, a, { volunteers: false });
  await expect(withUser(f.db, peer, (tx) => tx.execute(sql`
    select public.notification_area_lookup(${a}::uuid,${member},'office')`))).rejects.toMatchObject({ cause: { code: "42501" } });
  const { rows: [erasure] } = await withUser(f.db, member, (tx) => tx.execute(sql`select public.account_delete('DELETE') as result`));
  expect(erasure.result).toMatchObject({ outcome: "deleted" });
  expect((await f.admin.query("select user_id from notification_area_preferences where user_id=$1", [member])).rows).toEqual([]);
  expect((await getNotificationAreaPreferences(f.db, peer, a)).preferences.volunteers).toBe(false);
});
