import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { users } from "../../src/db/schema";
import { inviteMember } from "../../src/server/access";
import { createWorkspace } from "../../src/server/workspaces";
import { testDatabase } from "../database";

vi.mock("server-only", () => ({}));
process.env.BETTER_AUTH_SECRET ||= "synthetic-team-invitation-secret-0123456789";

// The invitation to a ministry's team: drawn and written to the test mailbox only, with the real 14 days. Nothing is sent.
let f: Awaited<ReturnType<typeof testDatabase>>, directory: string;
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "team-invite-"));
  vi.stubEnv("HARVEST_E2E_MAILBOX", path.join(directory, "mail"));
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example.test");
  f = await testDatabase();
  await f.db.insert(users).values({ id: "ti-owner", name: "Daniel Park", email: "ti-owner@example.invalid", emailVerified: true });
}, 240_000);
afterAll(async () => { vi.unstubAllEnvs(); await f?.close(); await rm(directory, { recursive: true, force: true }); });

it("writes the invitation to the test mailbox and says it was not delivered", async () => {
  const tenant = (await createWorkspace(f.db, "ti-owner", "Grace Church", "church")).tenantId;
  const answer = await inviteMember(f.db, "ti-owner", tenant, { email: "New.Person@example.invalid", role: "member" });
  expect(answer.delivered).toBe(false);
  const [mail] = (await readFile(path.join(directory, "mail.team-invitations"), "utf8")).trim().split("\n").map((line) => JSON.parse(line));
  expect(mail).toMatchObject({ to: "new.person@example.invalid", subject: "Join Grace Church on Harvest" });
  expect(mail.text).toContain("Daniel Park invites you to the team.");
  expect(mail.text).toContain("You join as Member");
  expect(mail.text).toContain(`Accept invitation: ${answer.acceptUrl}`);
  expect(mail.text).toContain("works for 14 days");
  expect(mail.html).toContain("Accept invitation");
});
