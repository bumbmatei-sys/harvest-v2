import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// After a no, the same invitation waits 30 days: the leader is told after which day, on the list and when they try again.
test("a leader sees from when a declined invitation can be sent again", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page, `wait-leader-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Waiting Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/volunteers`;
  const post = async (data: unknown, url = api) => page.request.post(url, { headers: { origin }, data });
  const team = await (await post({ action: "role", name: "Welcome team" })).json() as { id: string };
  const email = `wait-helper-${randomUUID()}@example.invalid`;
  const { id } = await (await post({ roleId: team.id, email }, `${api}/invitations`)).json() as { id: string };
  const context = await browser.newContext();
  try {
    const helper = await context.newPage();
    await signIn(helper, email);
    expect((await helper.request.post("/api/account/serving/invitations", { headers: { origin }, data: { id, action: "decline" } })).ok()).toBe(true);
  } finally { await context.close(); }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/volunteers?tab=teams`);
  await page.locator('[data-team-row="Welcome team"]').click();
  const sheet = page.locator("[data-team-sheet]");
  const waiting = sheet.locator("[data-team-invitations]");
  await expect(waiting.locator("[data-invite-wait]")).toHaveText(/^You can ask again from \d{1,2} \w{3}|^You can ask again from \w{3} \d{1,2}/);
  await page.screenshot({ path: "audit-shots/u07-invite-wait-390.png" });
  await sheet.locator("[data-team-invite]").click();
  const invite = page.getByRole("dialog", { name: "Invite" });
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(page.locator("[data-sonner-toast]").getByText(/You can ask again from/)).toBeVisible();
  await page.screenshot({ path: "audit-shots/u07-invite-wait-again-390.png" });
});
