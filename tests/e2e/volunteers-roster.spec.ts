import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

test("a collaborator with Volunteers manage can open the ministry roster", async ({ page, browser }) => {
  await signIn(page, `roster-owner-${randomUUID()}@example.invalid`);
  const ministry = await page.request.post("/api/workspaces", {
    headers: { origin },
    data: { name: "Synthetic Roster Ministry", audience: "church" },
  });
  expect(ministry.ok()).toBe(true);
  const { tenantId } = await ministry.json();
  const api = `/api/workspaces/${tenantId}`;

  const context = await browser.newContext();
  try {
    const manager = await context.newPage();
    const email = await signIn(manager, `roster-manager-${randomUUID()}@example.invalid`);
    const membership = await page.request.put(`${api}/members`, {
      headers: { origin },
      data: { email, role: "member" },
    });
    expect(membership.ok()).toBe(true);
    const grant = await page.request.put(`${api}/members`, {
      headers: { origin },
      data: { email, role: "collaborator", grants: { volunteers: "manage" } },
    });
    expect(grant.ok()).toBe(true);

    const createdRole = await manager.request.post(`${api}/volunteers`, {
      headers: { origin },
      data: { action: "role", name: "Synthetic setup team" },
    });
    expect(createdRole.ok()).toBe(true);
    const { id: roleId } = await createdRole.json();

    const day = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const createdSlot = await manager.request.post(`${api}/volunteers`, {
      headers: { origin },
      data: {
        action: "slot", roleId, title: "Synthetic setup shift", needed: 2,
        startsAt: `${day}T12:00:00Z`, endsAt: `${day}T13:00:00Z`,
      },
    });
    expect(createdSlot.ok()).toBe(true);
    const { id: slotId } = await createdSlot.json();

    const roster = await manager.goto(`${api}/volunteers?from=${day}&to=${day}`);
    expect(roster?.status()).toBe(200);
    expect(await roster?.json()).toMatchObject({
      roles: [expect.objectContaining({ id: roleId })],
      slots: [expect.objectContaining({ id: slotId, roleId, filled: 0 })],
      volunteers: [],
    });
  } finally {
    await context.close();
  }
});
