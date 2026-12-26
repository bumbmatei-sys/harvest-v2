import { randomUUID } from "node:crypto";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Points from the walk of the personal app: a church without a photo, the shared document's menu, a dead invitation, "Said no". Synthetic data.
const expect = baseExpect.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.WALK_SHOTS;

test("a dead invitation shows a drawing, and someone who said no is invited again with their address filled in", async ({ page, browser }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `walk-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Mission", audience: "church" } })).json()).tenantId as string;
  const email = `walk-${randomUUID()}@example.invalid`;
  const { acceptUrl } = await (await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "viewer", grants: {} } })).json() as { acceptUrl: string };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const invitee = await context.newPage();
  await signIn(invitee, email);
  await invitee.goto(acceptUrl);
  await invitee.getByRole("button", { name: "No, thank you" }).click();
  await expect(invitee.getByRole("heading", { name: "You said no" })).toBeVisible();
  await invitee.goto(acceptUrl);
  await expect(invitee.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
  await expect(invitee.locator("[data-invitation] svg, [data-invitation] img").first()).toBeVisible();
  if (shots) await invitee.screenshot({ path: `${shots}/closed.png` });
  await context.close();

  await page.goto(`/workspaces/${tenant}/home?settings=members/invitations`);
  await page.getByRole("button", { name: new RegExp(email.slice(0, 12)) }).click();
  await expect(page.getByPlaceholder(/email/i)).toHaveValue(email);
  await expect(page.getByRole("combobox", { name: "Role" })).toContainText("Viewer");
  if (shots) await page.screenshot({ path: `${shots}/ask-again.png` });
});
