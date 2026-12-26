import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Delete a file from Files (founder, 26 December 2026): one question in the normal confirm window from the ••• menu, on a computer and a phone.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

test("a file is deleted from its ••• menu after one question, on a computer and on a phone", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir("audit-shots/files-delete", { recursive: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/files`);
  for (const name of ["welcome.txt", "notes.txt"]) {
    await page.getByTestId("upload-open").click();
    await page.getByLabel("Choose file").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(`Synthetic ${name}\n`) });
    await page.getByRole("button", { name: "Upload file", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible();
    await page.keyboard.press("Escape");
  }
  const main = page.locator("main");
  await main.getByRole("button", { name: "Actions for welcome.txt" }).first().click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const question = page.getByRole("alertdialog", { name: "Delete welcome.txt?" });
  await expect(question).toContainText("can't be restored");
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).include('[role="alertdialog"]').analyze()).violations).toEqual([]);
  await page.screenshot({ path: "audit-shots/files-delete/confirm-1280.png" });
  await question.getByRole("button", { name: "Delete" }).click();
  await expect(question).toBeHidden();
  await expect(main.getByText("welcome.txt")).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const detail = page.locator("[data-file-detail]");
  // The row is drawn before the page is ready: tap until the file opens.
  await expect(async () => { await main.getByRole("button", { name: /^notes\.txt/ }).first().click(); await expect(detail).toBeVisible({ timeout: 3_000 }); }).toPass({ timeout: 90_000 });
  await detail.getByRole("button", { name: "Actions for notes.txt" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  const second = page.getByRole("alertdialog", { name: "Delete notes.txt?" });
  await expect(second).toBeVisible();
  await page.screenshot({ path: "audit-shots/files-delete/confirm-390.png" });
  await second.getByRole("button", { name: "Delete" }).click();
  await expect(second).toBeHidden();
  await expect(main.getByText("notes.txt")).toHaveCount(0);
});
