import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// Social accounts: the grouped list, the open drawer and the Disconnect window on a phone and a computer, in both colour schemes, then the removal
// itself. Test provider and the local test database only. SHOT_SCALE=2 takes the pictures at device scale 2.
const shots = process.env.SOCIAL_SHOTS ?? "/tmp/social-accounts-shots";
const scale = Number(process.env.SHOT_SCALE ?? 1);
const releaseAfter = releaseSocialConnectionsAfterEach();
test.use({ reducedMotion: "reduce", deviceScaleFactor: scale });
// The first visit of a page or route is built by the development server; the same wait the other social specs use.
const expect = base.configure({ timeout: 30_000 });

test("social accounts: list, drawer and disconnect on a phone and a computer", async ({ page }) => {
  test.setTimeout(240_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  releaseAfter(tenant);
  const api = `/api/workspaces/${tenant}/social`, send = (path: string, data: unknown) => page.request.post(`${api}${path}`, { headers: { origin }, data });
  // With no account yet: the drawing, the sentence and the one button.
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/workspaces/${tenant}/social/accounts`);
    await expect(page.getByText("No accounts connected")).toBeVisible();
    await expect(page.locator("[data-illustration]").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Connect an account" })).toHaveCount(1);
    await expect(page.getByTestId("accounts-list")).toHaveCount(0);
    await page.screenshot({ path: `${shots}/empty-${width}.png`, animations: "disabled" });
  }
  const ids: Record<string, string> = {};
  for (const platform of ["facebook", "linkedin"]) {
    const linked = await send("/connections", { provider: "fake", credential: "harvest-test-credential", accountRef: `test-${platform}` });
    expect(linked.status()).toBe(201);
    ids[platform] = (await linked.json()).connection.id;
  }
  const saved = await send("/drafts", { type: "post", content: "Sunday gathering at 10", connectionIds: [ids.facebook] });
  expect(saved.ok()).toBe(true);
  const { draft } = await saved.json() as { draft: { id: string; version: number } };
  const planned = await page.request.patch(`${api}/drafts/${draft.id}`, { headers: { origin }, data: { action: "schedule", version: draft.version, target: { kind: "time", scheduledFor: new Date(Date.now() + 86_400_000).toISOString(), timezone: "UTC" } } });
  expect(planned.ok()).toBe(true);

  const list = page.getByTestId("accounts-list"), card = page.getByTestId("account-card"), window = page.getByRole("alertdialog");
  const row = list.getByRole("button").filter({ has: page.locator('[data-account="facebook"]') });
  const check = async (name: string) => {
    await settleForAxe(page);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow`).toBe(true);
    await page.screenshot({ path: `${shots}/${name}.png`, animations: "disabled" });
  };
  for (const scheme of ["light", "dark"] as const) for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/social/accounts`);
    await expect(list.locator("[data-account]")).toHaveCount(2);
    await check(`list-${width}-${scheme}`);
    await row.click();
    await expect(card).toHaveAttribute("data-platform", "facebook");
    await check(`drawer-${width}-${scheme}`);
    const disconnect = card.getByRole("button", { name: "Disconnect" });
    // The end of a tall drawer, where the removal row is.
    await disconnect.scrollIntoViewIfNeeded();
    await check(`drawer-end-${width}-${scheme}`);
    expect((await disconnect.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    await disconnect.click();
    await expect(window).toContainText("1 scheduled post uses it");
    await check(`disconnect-${width}-${scheme}`);
    await window.getByRole("button", { name: "Cancel" }).click();
    await expect(window).toHaveCount(0);
    await expect(card).toBeVisible();
  }

  await card.getByRole("button", { name: "Disconnect" }).click();
  await window.getByRole("button", { name: "Disconnect" }).click();
  await expect(card).toHaveCount(0);
  await expect(list.locator("[data-account]")).toHaveCount(1);
  await expect(list.locator('[data-account="facebook"]')).toHaveCount(0);
  // The post that had only this account is a draft again.
  const status = await (await page.request.get(`${api}/publishing-status?draftId=${draft.id}`)).json() as { items: { state: string }[] };
  expect(status.items.map((item) => item.state)).toEqual(["draft"]);

  // Settings, Connections says the same as this page for an account that needs attention.
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try { await admin.query("update social_connections set health = 'failing', version = version + 1 where id = $1", [ids.linkedin]); } finally { await admin.end(); }
  await page.goto(`/workspaces/${tenant}/crm/people?settings=connections`);
  await expect(page.getByRole("dialog").getByRole("button", { name: /^LinkedIn.*Needs attention/ })).toBeVisible();
});
