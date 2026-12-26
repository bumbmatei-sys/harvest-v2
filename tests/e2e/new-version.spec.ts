import { randomUUID } from "node:crypto";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A new version reaches the server while the app is open: a file it still asks for is gone. "Try again" has to get the person out.
const expect = base.configure({ timeout: 60_000 });

test("after an update, Try again on a failed screen loads the app again", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `update-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const course = (await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", title: "Foundations", slug: `c-${randomUUID().slice(0, 8)}`, summary: "", visibility: "listed", labels: { level: null, section: null, lesson: null }, sections: [] } })).json()).id as string;
  await page.goto(`/workspaces/${tenant}/products/${course}`);
  const add = page.locator("[data-builder-add]").filter({ visible: true }).first();
  await expect(add).toBeVisible();
  await page.waitForLoadState("networkidle");
  const addText = async () => { await add.click(); await page.locator('[data-builder-tile="text"]').filter({ visible: true }).first().click(); };

  // What the open page does not hold yet is gone until the page is loaded again, as after a deploy.
  let loaded = 0;
  page.on("request", (request) => { if (request.resourceType() === "document") loaded++; });
  await page.route("**/_next/static/**/*.js*", (route) => (loaded ? route.continue() : route.fulfill({ status: 404, body: "" })));
  await addText();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect.poll(() => loaded).toBeGreaterThan(0);
  await expect(add).toBeVisible();
  await page.waitForLoadState("networkidle");
  await addText();
  await expect(page.locator(".ProseMirror").filter({ visible: true }).first()).toBeVisible();
});
