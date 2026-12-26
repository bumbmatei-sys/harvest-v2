import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import * as schema from "../../src/db/schema";
import { users } from "../../src/db/schema";
import { saveChatSettings } from "../../src/server/community-chat";
import { dmSend, dmStart } from "../../src/server/community-dm";
import { createCommunity } from "../../src/server/communities";
import { deleteMyAccount } from "../../src/server/account-deletion";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
// U01-01 lock audit (0271). A direct message is allowed partly on the recipient's ministry role, so the send locks both people's rows. Under the
// restricted owner only the sender's was locked. Separate connections, synthetic data only.
let f: Awaited<ReturnType<typeof testDatabase>>, pool: Pool, many: Awaited<ReturnType<typeof testDatabase>>["db"], tenant: string, club: string;
// A new sender per message: one person may only start a few conversations a day.
const slug = "dm-locks", owner = "dm-lock-owner";
let spares = 0;

async function member(id: string, role: "member" | "owner" = "member") {
  await f.db.insert(users).values({ id, name: id, email: `${id}@example.invalid`, emailVerified: true });
  if (role === "owner") await f.admin.query("insert into workspace_members(tenant_id,user_id,role_id) values ($1,$2,'owner')", [tenant, id]);
  await f.admin.query("insert into community_memberships(tenant_id,community_id,user_id,role,status) values($1,$2,$3,$4,'active')", [tenant, club, id, role === "owner" ? "admin" : "member"]);
  await f.admin.query("insert into entitlements(tenant_id,user_id,resource_type,resource_id,source) values($1,$2,'community',$3,'admin_grant')", [tenant, id, club]);
}
async function newSender() {
  const id = `dm-lock-from-${++spares}`;
  await member(id);
  return id;
}
const message = (from: string, to: string) => dmStart(many, from, slug, { targetUserId: to, body: "Synthetic private message", client_id: randomUUID() });
const codes = (results: PromiseSettledResult<unknown>[]) => results.flatMap((result) => {
  if (result.status === "fulfilled") return [];
  let error = result.reason as { code?: string; cause?: unknown };
  while (error.cause) error = error.cause as typeof error;
  return [error.code ?? ""];
});

beforeAll(async () => {
  vi.stubEnv("HARVEST_COMMUNITIES", "enabled");
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values({ id: owner, name: owner, email: `${owner}@example.invalid`, emailVerified: true });
  tenant = (await createWorkspace(f.db, owner, "DM lock ministry", "church")).tenantId;
  club = (await createCommunity(f.db, owner, tenant, { name: "DM lock group", slug })).id;
  await f.admin.query("update communities set status = 'published'");
  await saveChatSettings(f.db, owner, slug, { chatEnabled: true, dmPolicy: "members" });
  pool = new Pool({ connectionString: f.appURL, max: 4 });
  many = drizzle(pool, { schema }) as typeof many;
}, 180_000);
afterAll(async () => { await pool?.end(); vi.unstubAllEnvs(); await f?.close(); });

it("makes a message wait while the recipient's ministry role is being changed", async () => {
  const recipient = `dm-lock-to-${++spares}`;
  await member(recipient, "owner");
  const sender = await newSender();
  await f.admin.query("begin");
  let waiting: Promise<unknown>;
  try {
    await f.admin.query("select 1 from workspace_members where tenant_id = $1 and user_id = $2 for update", [tenant, recipient]);
    waiting = message(sender, recipient);
    const early = await Promise.race([waiting.then(() => "finished"), new Promise<string>((resolve) => setTimeout(() => resolve("waiting"), 1_500))]);
    expect(early).toBe("waiting");
  } finally { await f.admin.query("commit"); }
  await expect(waiting).resolves.toMatchObject({ outcome: "ok" });
});

it.each(["a first message", "a reply"])("never deadlocks %s against the recipient deleting their account", async (kind) => {
  for (let round = 0; round < 15; round++) {
    const recipient = `dm-lock-to-${++spares}`;
    await member(recipient, "owner");
    const sender = await newSender();
    let send = () => message(sender, recipient);
    if (kind === "a reply") {
      const opened = await message(sender, recipient) as { outcome: string; conversationId: string };
      expect(opened.outcome).toBe("ok");
      send = () => dmSend(many, sender, slug, opened.conversationId, { body: "Synthetic reply", client_id: randomUUID() });
    }
    const results = await Promise.allSettled([send(), deleteMyAccount(many, recipient, new Date(), { confirm: "DELETE" }, null)]);
    expect(codes(results), `round ${round}`).not.toContain("40P01");
    expect(results[1].status, `round ${round}`).toBe("fulfilled");
  }
});
