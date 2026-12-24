import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { database } from "./helpers/reading-plans";

// U07-05: a file of the project is picked as evidence on its report draft. Synthetic records only; the file row has no stored bytes.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

for (const [width, scheme] of [[390, "light"], [1440, "dark"]] as const) {
  test(`a report draft takes a project file as evidence at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const email = await signIn(page);
    const headers = { origin };
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Harvest week", type: "conference" } })).json()).id as string;
    const file = randomUUID();
    await database((admin) => admin.query("insert into files (id, tenant_id, owner_id, key, name, mime, size, checksum, status) select $1,$2,u.id,$3,'Attendance sheet.pdf','application/pdf',10,repeat('a',64),'ready' from users u where u.email = $4",
      [file, tenant, `workspaces/${tenant}/files/${file}`, email]));
    expect((await page.request.put(`/api/workspaces/${tenant}/campaigns/${project}/links`, { headers, data: { kind: "file", targetId: file, linked: true } })).ok()).toBe(true);
    expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${project}/report`, { headers, data: { action: "start" } })).ok()).toBe(true);
    await page.goto(`/workspaces/${tenant}/campaigns/${project}?tab=report`);
    const report = page.locator("[data-project-report]"), pick = report.getByRole("checkbox", { name: "Attendance sheet.pdf" });
    await expect(async () => { await pick.check({ timeout: 2_000 }); await expect(pick).toBeChecked({ timeout: 2_000 }); }).toPass({ timeout: 90_000 });
    await report.getByLabel("What happened").or(report.locator("#report-summary")).first().fill("Three evenings, all held.");
    await settleForAxe(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await report.locator("[data-report-evidence-pick]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/u07-report-evidence-pick-${width}-${scheme}.png` });
    await report.getByRole("button", { name: /review/i }).click();
    await expect(report.locator("[data-report-evidence]")).toContainText("Attendance sheet.pdf");
    await settleForAxe(page);
    await page.screenshot({ path: `${dir}/u07-report-evidence-${width}-${scheme}.png` });
  });
}

test("a project with no files offers Add a file, which uploads, links and picks it", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const project = (await (await page.request.post(`/api/workspaces/${tenant}/campaigns`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { name: "Harvest week", type: "conference" } })).json()).id as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/campaigns/${project}/report`, { headers, data: { action: "start" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/campaigns/${project}?tab=report`);
  const report = page.locator("[data-project-report]"), row = report.getByRole("button", { name: "Add a file" });
  await expect(async () => {
    const chooser = page.waitForEvent("filechooser", { timeout: 2_000 });
    await row.click();
    await (await chooser).setFiles({ name: "attendance.txt", mimeType: "text/plain", buffer: Buffer.from("Synthetic attendance\n") });
  }).toPass({ timeout: 90_000 });
  await expect(report.getByRole("checkbox", { name: "attendance.txt" })).toBeChecked({ timeout: 60_000 });
  await page.screenshot({ path: `${dir}/u07-report-file-added-390.png` });
});
