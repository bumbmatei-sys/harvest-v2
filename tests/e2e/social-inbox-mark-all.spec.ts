import type { Route } from "@playwright/test";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";

// Fake provider, synthetic conversations only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const releaseAfter = releaseSocialConnectionsAfterEach();

test("Mark all read pressed while the list is still loading leaves no unread row", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/social`;
  releaseAfter(tenant);
  expect((await page.request.post(`${api}/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" } })).status()).toBe(201);
  await page.goto(`/workspaces/${tenant}/social/inbox`);
  const dots = page.locator('[data-testid="unread-dot"]:visible');
  await expect(dots.first()).toBeVisible();

  // The list is read again and held, then "Mark all read" is pressed and its answer is held too: the rows arrive in between.
  const hold = () => {
    let release!: () => void, asked!: () => void;
    const letGo = new Promise<void>((resolve) => { release = resolve; }), waiting = new Promise<void>((resolve) => { asked = resolve; });
    const handle = async (route: Route) => { if (route.request().method() !== "POST") return route.fallback(); asked(); await letGo; await route.fallback().catch(() => undefined); };
    return { handle, release, waiting };
  };
  const list = hold(), bulk = hold();
  await page.route(`**${api}/inbox`, list.handle);
  await page.route(`**${api}/inbox/bulk`, bulk.handle);
  await page.getByTestId("status-chips").getByRole("button", { name: "Unread", exact: true }).click();
  await list.waiting;
  await page.getByTestId("mark-all-read").click();
  await bulk.waiting;
  list.release();
  await expect(dots.first()).toBeVisible();
  bulk.release();
  await expect(page.getByTestId("mark-all-read")).toBeDisabled();
  await expect(dots).toHaveCount(0);
});
