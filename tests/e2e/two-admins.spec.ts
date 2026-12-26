import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Two people on the same record: what one changed is not undone by the other's open screen.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });

test("a second open event screen changes only the switch it presses, so a hidden location stays hidden", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const id = crypto.randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 4 * 86_400_000;
  const send = async (method: "put" | "patch", path: string, data: object) => expect((await page.request[method](path, { headers: { origin }, data })).status(), path).toBe(200);
  await send("put", url, { version: 0, title: "Sunday gathering", description: "Worship and a shared meal.", timeZone: "Europe/Bucharest", capacity: 40, joinUrl: null, location: "12 Main Street",
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() });
  await send("patch", url, { action: "publish", version: 1 });
  await send("put", `${url}/public-page`, { listed: true, online: false, showLocation: true });
  const other = await page.context().newPage();
  for (const screen of [page, other]) {
    await screen.goto(`/workspaces/${tenant}/events/${id}/edit`);
    await expect(screen.locator("[data-event-row=place]")).toBeVisible();
    await screen.waitForLoadState("networkidle");
  }
  const state = async () => (await page.request.get(`${url}/public-page`)).json();
  await page.locator("[data-event-row=place]").click();
  await page.getByLabel("Show location publicly").click();
  await expect.poll(state).toMatchObject({ showLocation: false });
  await other.locator("[data-event-row=who]").click();
  const listed = other.getByLabel("Show on public page");
  await listed.click();
  await expect.poll(state).toMatchObject({ listed: false, showLocation: false });
  await expect(listed).toBeEnabled();
  await listed.click();
  await expect.poll(state).toMatchObject({ listed: true, showLocation: false });
});
