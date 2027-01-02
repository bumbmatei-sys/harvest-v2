import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Screens ask for each thing once, and a signed-out visitor is not asked for what only a signed-in person has.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

function counted(page: Page, path: RegExp) {
  const seen: string[] = [];
  page.on("request", (request) => { if (request.method() === "GET" && path.test(new URL(request.url()).pathname)) seen.push(request.url()); });
  return seen;
}

test("a signed-out visitor's phone asks for nobody's preferences", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const asked = counted(page, /^\/api\/account\/home-prefs$/);
  for (const path of ["/discover", "/bible"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  }
  expect(asked).toEqual([]);
});

test("saved verses and the Docs bell are each read once", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page, `once-${randomUUID()}@example.invalid`);
  const saved = counted(page, /^\/api\/account\/bible\/saved$/);
  await page.goto("/account/bible/saved");
  await expect(page.locator("[data-saved-verses]")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(saved).toHaveLength(1);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const notices = counted(page, /\/docs\/notifications$/);
  await page.goto(`/workspaces/${tenant}/docs`);
  await expect(page.getByRole("button", { name: /Notifications/ }).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(notices).toHaveLength(1);
});
