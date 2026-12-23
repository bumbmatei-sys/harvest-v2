import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Pictures of six drawers and dialogs for the form look (founder, 23 Dec 2026), written to audit-shots/ (never committed).
const tag = process.env.FORM_LOOK_TAG ?? "after";

async function picture(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.screenshot({ path: `audit-shots/${tag}-${name}-${width}-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}

test("six drawers and dialogs", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, dialog = () => page.getByRole("dialog").filter({ visible: true }).last();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });

    await page.goto(`${root}/crm/people?create=person`);
    await expect(dialog().getByLabel("Full name")).toBeVisible();
    // The shared look: a filled field with no line, 48px on a phone; the focused one keeps its ring.
    const email = dialog().getByLabel(/Email address/);
    await expect(email).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(email).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    if (width === 390) expect((await email.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await email.focus();
    await expect(email).not.toHaveCSS("box-shadow", "none");
    await expect(email).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await dialog().getByLabel("Full name").focus();
    await picture(page, "1-person", width);
    await dialog().getByLabel("Full name").fill("   ");
    await dialog().getByRole("button", { name: "Save person" }).click();
    await expect(dialog().getByRole("alert")).toBeVisible();
    await dialog().getByRole("button", { name: "Save person" }).scrollIntoViewIfNeeded();
    await dialog().getByRole("alert").scrollIntoViewIfNeeded();
    await picture(page, "5-error", width);

    await page.goto(`${root}/home?settings=members`);
    await page.locator("[data-invite-open]").click();
    await expect(page.getByRole("dialog", { name: "Invite a member" })).toBeVisible();
    await picture(page, "2-invite", width);

    await page.goto(`${root}/reading-plans`);
    await page.getByRole("link", { name: "New plan" }).first().click();
    await page.locator("#plan-title").fill("Seven days of hope");
    await page.getByRole("button", { name: /add (a )?day/i }).click();
    if (width === 390) await expect(dialog()).toBeVisible();
    await picture(page, "3-plan", width);

    await page.goto(`${root}/crm/imports?entity=person`);
    await expect(dialog()).toBeVisible();
    // Choices stay radios: the arrow keys move the choice, shown as rows one under the other.
    const [people, organizations] = [dialog().getByRole("radio", { name: "People" }), dialog().getByRole("radio", { name: "Organizations" })];
    await expect(people).toBeChecked();
    expect((await organizations.locator("xpath=..").boundingBox())!.y).toBeGreaterThan((await people.locator("xpath=..").boundingBox())!.y);
    await picture(page, "4-choices", width);
    await people.focus();
    // Held until the choice follows: the radio group checks what an arrow key focuses while the key is down.
    await page.keyboard.down("ArrowDown");
    await expect(organizations).toBeChecked();
    await page.keyboard.up("ArrowDown");

    await page.goto(`${root}/crm/tasks?create=task`);
    await expect(dialog().locator("#task-title")).toBeVisible();
    await picture(page, "6-task", width);
  }
});
