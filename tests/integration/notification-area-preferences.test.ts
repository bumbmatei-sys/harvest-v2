import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { testDatabase } from "../database";
import { notificationAreaKeys, users } from "../../src/db/schema";
import { createWorkspace, putMember } from "../../src/server/workspaces";
import { createTask } from "../../src/server/crm-tasks";
import { notify } from "../../src/server/docs-notify";
import { getNotificationAreaPreferences, updateNotificationAreaPreferences } from "../../src/server/notification-area-preferences";
import { withTenant } from "../../src/server/tenancy";

vi.mock("server-only", () => ({}));
let f: Awaited<ReturnType<typeof testDatabase>>;
let a: string, b: string;
const [owner, member, peer] = ["owner", "member", "peer"].map((id) => `area-${id}`);
const email = (id: string) => `${id}@example.invalid`;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values([owner, member, peer].map((id) => ({ id, name: id, email: email(id) })));
  a = (await createWorkspace(f.db, owner, "Synthetic ministry A")).tenantId;
  b = (await createWorkspace(f.db, owner, "Synthetic ministry B")).tenantId;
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
