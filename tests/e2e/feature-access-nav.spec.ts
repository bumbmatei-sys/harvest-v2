import { randomUUID } from "node:crypto";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Per-feature access: a collaborator who accepts an invitation sees only the areas granted; a guest sees no feature entries.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce" });
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const sidebar = (page: Page) => page.getByRole("navigation", { name: /^Ministry navigation/ });

test("a collaborator with Social only sees Social; a guest sees no features", async ({ page, browser }) => {
  test.setTimeout(300_000);
  await signIn(page, `access-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const join = async (role: string, grants: object) => {
    const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
    const guest = await context.newPage(), email = await signIn(guest, `access-invitee-${randomUUID()}@example.invalid`);
    const invite = await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role, grants } });
    expect(invite.status()).toBe(201);
    // The invitee opens the link in the browser and accepts on the invitation page.
    await guest.goto((await invite.json()).acceptUrl);
    await guest.getByRole("button", { name: "Accept invitation" }).click();
    await expect(guest.getByRole("heading", { name: "Invitation accepted" })).toBeVisible();
    await guest.getByRole("link", { name: "Open ministry" }).click();
    await expect(guest).toHaveURL(new RegExp(`/workspaces/${tenant}`));
    return { guest, context };
  };
  const social = await join("collaborator", { social: "manage" });
  await social.guest.goto(`/workspaces/${tenant}/social/planner`);
  await expect(social.guest.locator("[data-hydrated=true]")).toBeVisible();
  await expect(sidebar(social.guest).getByRole("link", { name: "People", exact: true })).toHaveCount(0);
  await expect(sidebar(social.guest).getByRole("link", { name: "Documents", exact: true })).toHaveCount(0);
  await social.guest.goto(`/workspaces/${tenant}/crm/people`);
  await expect(social.guest.getByRole("link", { name: "People", exact: true })).toHaveCount(0);
  const guest = await join("guest", {});
  await guest.guest.goto(`/workspaces/${tenant}`);
  await expect(sidebar(guest.guest).getByRole("link")).toHaveCount(0);
  await social.context.close(); await guest.context.close();
});
