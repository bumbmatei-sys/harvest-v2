import { randomUUID } from "node:crypto";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// A live item's sales page is public: what is typed there goes out only on "Publish changes", and is kept on the device until then. Synthetic records only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const headers = { origin };
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/sales-publish-shots";
async function look(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
    await settleForAxe(page);
    await page.screenshot({ path: `${shots}/${name}-${page.viewportSize()!.width}-${scheme}.png` });
  }
}

async function liveCourse(page: Page) {
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `walk-${randomUUID().slice(0, 8)}`;
  const body = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Talk with God." }] }] };
  const made = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers, data: { kind: "course", slug, title: "Walking with God", visibility: "listed", lessons: [{ title: "Prayer", body, published: true }] } })).json() as { id: string; version: number };
  expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${made.id}/state`, { headers, data: { version: made.version, state: "published" } })).status()).toBe(200);
  const api = `/api/workspaces/${tenant}/catalog/${made.id}/landing`;
  const stored = async () => ((await (await page.request.get(api)).json()) as { landing: { subtitle: string; version: number } }).landing;
  await page.goto(`/workspaces/${tenant}/products/${made.id}`);
  const open = async () => expect(async () => { await page.locator('[data-builder-screen] [data-builder-section="sales"]').click({ timeout: 2_000 }); await expect(page.locator("#sales-subtitle")).toBeVisible({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  await open();
  return { api, stored, open, drawer: page.locator('[data-builder-panel="sales"]'), subtitle: page.locator("#sales-subtitle") };
}

test("a live sales page changes for the public only on Publish changes, and keeps the words until then", async ({ page }) => {
  test.setTimeout(600_000);
  const { stored, open, drawer, subtitle } = await liveCourse(page);
  const publish = drawer.getByRole("button", { name: "Publish changes" });
  await expect(publish).toBeDisabled();
  await subtitle.fill("Ten minutes a day");
  await page.waitForTimeout(3_000);
  expect((await stored()).subtitle).toBe("");
  await look(page, "unpublished");
  // Closing asks nothing: the words are on the device, and come back, also after a reload.
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await expect(drawer).toBeHidden();
  await page.reload();
  await open();
  await expect(subtitle).toHaveValue("Ten minutes a day");
  await publish.click();
  await expect.poll(async () => (await stored()).subtitle).toBe("Ten minutes a day");
  await expect(publish).toBeDisabled();
  await page.reload();
  await open();
  await expect(subtitle).toHaveValue("Ten minutes a day");
  await expect(publish).toBeDisabled();
});

test("signing out with unpublished words asks first", async ({ page }) => {
  test.setTimeout(600_000);
  const { drawer, subtitle } = await liveCourse(page);
  await subtitle.fill("Not published yet");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  const tenant = page.url().split("/workspaces/")[1].split("/")[0];
  await page.goto(`/workspaces/${tenant}/crm/people?settings=home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.getByRole("dialog").first().getByRole("tab", { name: "Personal" }).click();
  const signOut = page.locator('[data-settings-row="sign-out"]'), ask = page.getByRole("alertdialog");
  const kept = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes("sales:")).length);
  // Settings asks whether to sign out at all; the unpublished words are asked about next.
  const start = async () => { await signOut.click(); await ask.getByRole("button", { name: "Sign out" }).click(); await expect(ask).toContainText("You have changes that are not published."); };
  await start();
  await look(page, "sign-out");
  await ask.getByRole("button", { name: "Stay" }).click();
  await expect(ask).toHaveCount(0);
  expect(await kept()).toBe(1);
  await start();
  await ask.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/sign-in/);
  await expect(async () => expect(await kept()).toBe(0)).toPass();
});

test("discarding goes back to what is public; words written on an older page are only offered", async ({ page }) => {
  test.setTimeout(600_000);
  const { api, stored, open, drawer, subtitle } = await liveCourse(page);
  await subtitle.fill("A draft I will drop");
  await drawer.getByRole("button", { name: "Discard changes" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard changes" }).click();
  await expect(subtitle).toHaveValue("");

  await subtitle.fill("Written before the other change");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  const now = ((await (await page.request.get(api)).json()) as { landing: Record<string, unknown> }).landing;
  const { sampleFileIds, sampleSourceId, ...sent } = now;
  void sampleFileIds; void sampleSourceId;
  expect((await page.request.put(api, { headers, data: { ...sent, subtitle: "Changed by a colleague" } })).status()).toBe(200);
  await page.reload();
  await open();
  await expect(subtitle).toHaveValue("Changed by a colleague");
  await expect(drawer.getByText("The page changed since you wrote your unpublished words.")).toBeVisible();
  await look(page, "older");
  // Typing on while they are on offer does not write over them.
  await subtitle.fill("Something new, typed meanwhile");
  await drawer.locator("[data-sheet-dismiss]").first().click();
  await open();
  await expect(subtitle).toHaveValue("Something new, typed meanwhile");
  await drawer.getByRole("button", { name: "Show my words" }).click();
  await expect(subtitle).toHaveValue("Written before the other change");
  expect((await stored()).subtitle).toBe("Changed by a colleague");
});
