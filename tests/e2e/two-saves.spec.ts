import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Lost words: somebody (or the person's other device) saved first. The typed words stay, one line says so and offers both.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("my profile on two devices: an older screen keeps the other's words, and asks when both changed one field", async ({ page, context }) => {
  test.setTimeout(300_000);
  await signIn(page, `two-${randomUUID()}@example.invalid`);
  const headers = { origin };
  const profile = async () => (await (await page.request.get("/api/account/profile")).json()) as { name: string; cityRegion: string | null };
  const save = async (data: { name: string; cityRegion: string | null }) => expect((await page.request.put("/api/account/profile", { headers, data: { ...data, locale: null } })).ok()).toBe(true);
  await save({ name: "Synthetic Ana", cityRegion: "Cluj" });
  const old = await context.newPage();
  await old.goto("/account/profile");
  const name = old.locator("#account-name"), city = old.locator("#account-city"), clash = old.locator("[data-save-clash]");
  await expect(name).toBeEnabled();
  // The other device saves a town; this screen changes only the name.
  await save({ name: "Synthetic Ana", cityRegion: "Iasi" });
  await name.fill("Synthetic Anna");
  await name.blur();
  await expect.poll(profile).toMatchObject({ name: "Synthetic Anna", cityRegion: "Iasi" });
  await expect(city).toHaveValue("Iasi");
  await expect(clash).toHaveCount(0);
  // Both change the town.
  await save({ name: "Synthetic Anna", cityRegion: "Sibiu" });
  await city.fill("Brasov");
  await city.blur();
  await expect(clash).toContainText("Changed on another device.");
  await expect(city).toHaveValue("Brasov");
  expect((await profile()).cityRegion).toBe("Sibiu");
  await settleForAxe(old);
  expect((await new AxeBuilder({ page: old }).include("[data-save-clash]").analyze()).violations).toEqual([]);
  await clash.getByRole("button", { name: "Keep mine" }).click();
  await expect.poll(async () => (await profile()).cityRegion).toBe("Brasov");
  await expect(clash).toHaveCount(0);
});

test("a project report: a file added while somebody else saved never brings their version under old words", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Clash Church", audience: "church" } })).json()).tenantId as string;
  const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Harvest week", type: "conference" } })).json()).id as string;
  const api = `/api/workspaces/${tenant}/campaigns/${project}/report`;
  const started = await (await page.request.post(api, { headers, data: { action: "start" } })).json() as { open: { revision: number } };
  await page.goto(`/workspaces/${tenant}/campaigns/${project}?tab=report`);
  const report = page.locator("[data-project-report]"), words = report.locator("#report-summary"), clash = report.locator("[data-save-clash]");
  // The dev server renders first and hydrates after: typing before that is lost.
  await expect(async () => { await words.fill("My words"); await expect(report.getByRole("button", { name: "Send to review" })).toBeEnabled({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
  expect((await page.request.post(api, { headers, data: { action: "save", revision: started.open.revision, summary: "Their words" } })).ok()).toBe(true);
  await expect(async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 2_000 });
    await report.getByRole("button", { name: "Add a file" }).click();
    await (await chooser).setFiles({ name: "attendance.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic attendance\n") });
  }).toPass({ timeout: 90_000 });
  await expect(clash).toContainText("Someone else saved this first.", { timeout: 60_000 });
  await expect(words).toHaveValue("My words");
  await expect(report.getByRole("button", { name: "Send to review" })).toBeDisabled();
  await clash.getByRole("button", { name: "Use theirs" }).click();
  await expect(words).toHaveValue("Their words");
  await expect(report.getByRole("button", { name: "Send to review" })).toBeEnabled();
});
