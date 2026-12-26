import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { testDatabase } from "../database";
import { users } from "../../src/db/schema";
import { createWorkspace, putMember, workspacePeopleFeatures } from "../../src/server/workspaces";

// Which optional parts of People are on: read by those who manage members (owner and admins), and by no one else.
let f: Awaited<ReturnType<typeof testDatabase>>, tenant: string;
beforeAll(async () => {
  f = await testDatabase({ migrationOwner: true });
  await f.db.insert(users).values(["pf-owner", "pf-member", "pf-other"].map((id) => ({ id, name: id, email: `${id}@example.invalid`, emailVerified: true })));
  tenant = (await createWorkspace(f.db, "pf-owner", "Fixture church", "church")).tenantId;
  await createWorkspace(f.db, "pf-other", "Other church", "church");
  await putMember(f.db, "pf-owner", tenant, "pf-member@example.invalid", "member");
}, 240_000);
afterAll(async () => { await f?.close(); });

it("answers the owner, and neither a plain member nor another ministry's owner", async () => {
  await expect(workspacePeopleFeatures(f.db, "pf-owner", tenant)).resolves.toEqual({ organizations: expect.any(Boolean), pipelines: expect.any(Boolean) });
  await expect(workspacePeopleFeatures(f.db, "pf-member", tenant)).rejects.toMatchObject({ status: 403 });
  await expect(workspacePeopleFeatures(f.db, "pf-other", tenant)).rejects.toMatchObject({ status: expect.any(Number) });
});
