import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A collaborator given one area reaches it from the phone's app menu (it showed only what every member has). Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

test("a collaborator given only Tasks, then only Communities, finds it in the phone menu", async ({ page, browser }) => {
  test.setTimeout(420_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await context.newPage();
  const email = await signIn(member, `collab-${Date.now()}@example.invalid`);
  const put = (role: string, grants: Record<string, string>) => page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role, grants } });
  expect((await put("member", {})).ok()).toBe(true);
  // The app's own name, or the drawer tile it stands behind.
  for (const [area, names, address] of [["tasks", /^(Tasks|Workspace)$/, /\/crm\/tasks/], ["communities", /^(Communities|Products)$/, /\/communities$/]] as const) {
    expect((await put("collaborator", { [area]: "view" })).status()).toBe(200);
    await member.goto(`/workspaces/${tenant}/home`);
    await expect(member.locator("[data-hydrated=true]")).toBeVisible({ timeout: 90_000 });
    const grid = member.locator("[data-app-grid]");
    await expect(async () => { if (!(await grid.count())) await member.getByRole("button", { name: "Open applications" }).click(); await expect(grid).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 40_000 });
    await grid.getByRole("link", { name: names }).click();
    await expect(member).toHaveURL(address, { timeout: 90_000 });
  }
  await context.close();
});
