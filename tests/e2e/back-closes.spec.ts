import { randomUUID } from "node:crypto";
import { openAccountMenu } from "./helpers/account-menu";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { attached } from "./helpers/webkit";

// Back (the browser's button and Android's) closes what is open before it leaves the page. Synthetic records only.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

for (const [width, height] of [[390, 844], [1280, 900]] as const) {
  test(`Back closes a drawer or dialog first, then leaves (${width})`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height });
    await signIn(page, `back-${width}-${randomUUID()}@example.invalid`);
    const post = async (url: string, data: unknown, headers: Record<string, string> = {}) => {
      const response = await page.request.post(url, { headers: { origin, ...headers }, data });
      expect(response.ok(), url).toBe(true);
      return response.json() as Promise<{ id: string; tenantId: string }>;
    };
    const tenant = (await post("/api/workspaces", { name: "Synthetic Back Church", audience: "church" })).tenantId;
    const root = `/workspaces/${tenant}`;
    const project = (await post(`/api/workspaces/${tenant}/campaigns`, { name: "Spring outreach", type: "conference" }, { "Idempotency-Key": randomUUID() })).id;

    await page.goto(`${root}/campaigns`);
    await page.goto(`${root}/campaigns/${project}`);
    // From 1024px the project's options are a small menu (left to Escape and outside clicks), below it a sheet.
    const open = page.locator("[data-project-options]"), sheet = page.locator(width >= 1024 ? "[data-project-menu]" : "[data-project-sheet]");
    if (width >= 1024) {
      // Back closes the dialog the menu opens.
      const confirm = page.getByRole("alertdialog");
      await open.click();
      await sheet.getByRole("menuitem", { name: /Archive project/ }).click();
      await expect(confirm).toBeVisible();
      await page.goBack();
      await expect(confirm).toHaveCount(0);
    } else {
      await open.click();
      await expect(sheet).toBeVisible();
      await page.goBack();
      await expect(sheet).toHaveCount(0);
    }
    await expect(page).toHaveURL(new RegExp(`${project}$`));
    // Closed from the screen, one Back still leaves.
    await open.click();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/campaigns$/);
    // A link inside a sheet still arrives.
    await page.goto(`${root}/campaigns/${project}`);
    await open.click();
    await sheet.getByRole(width >= 1024 ? "menuitem" : "link", { name: /Back to projects/ }).click();
    await expect(page).toHaveURL(/\/campaigns$/);
    await page.waitForTimeout(1500);
    await expect(page).toHaveURL(/\/campaigns$/);
  });
}

test("a list comes back as it was left, and the old Appearance address opens Settings", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, `return-${randomUUID()}@example.invalid`);
  const post = async (url: string, data: unknown) => {
    const response = await page.request.post(url, { headers: { origin }, data });
    expect(response.ok(), url).toBe(true);
    return response.json() as Promise<{ id: string; tenantId: string }>;
  };
  const tenant = (await post("/api/workspaces", { name: "Synthetic Return Church", audience: "church" })).tenantId;
  const root = `/workspaces/${tenant}`;
  const person = (await post(`/api/workspaces/${tenant}/contacts`, { name: "Synthetic helper" })).id;

  // A search typed on a list is still there after going elsewhere and coming back.
  await page.goto(`${root}/connect/links`);
  const search = page.getByRole("searchbox").first();
  await attached(search);
  await search.fill("winter");
  await page.goto(`${root}/home`);
  await page.goto(`${root}/connect/links`);
  await expect(search).toHaveValue("winter");

  // "All people" returns to the filtered list, not the bare one.
  await page.goto(`${root}/crm/people?q=synthetic`);
  await expect(page.getByRole("link", { name: "Synthetic helper" }).first()).toBeVisible();
  // The list keeps its filter once it is ready; leaving before that keeps nothing.
  await attached(page.getByRole("searchbox").filter({ visible: true }).first());
  await page.goto(`${root}/crm/people/${person}`);
  await expect(page.getByRole("link", { name: "All people" })).toHaveAttribute("href", `${root}/crm/people?q=synthetic`);

  await page.goto(`${root}/appearance`);
  await expect(page).toHaveURL(/settings=appearance/);
  await expect(page.getByRole("dialog")).toBeVisible();
});

async function ministry(page: import("@playwright/test").Page, label: string) {
  await signIn(page, `${label}-${randomUUID()}@example.invalid`);
  const response = await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Synthetic Back Church", audience: "church" } });
  expect(response.ok()).toBe(true);
  return `/workspaces/${((await response.json()) as { tenantId: string }).tenantId}`;
}

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  test(`Settings: Back closes it a level at a time, then leaves; no way of opening or closing traps it (${width})`, async ({ page }) => {
    test.setTimeout(420_000);
    await page.setViewportSize({ width, height });
    const root = await ministry(page, `settings-back-${width}`), phone = width < 768;
    const popup = page.getByRole("dialog", { name: "Settings", exact: true });
    const at = (path: string) => expect(page).toHaveURL(new RegExp(`${root}/${path}$`));
    const fromMenu = async () => {
      await page.getByRole("button", { name: "Account menu", exact: true }).click();
      await (phone ? page.getByRole("button", { name: /^Settings/ }) : page.getByRole("menuitem", { name: "Settings", exact: true })).click();
    };
    const openings: [string, () => Promise<unknown>][] = [
      ["account menu", fromMenu],
      ["address", () => page.goto(`${root}/home?settings=${phone ? "home" : "profile"}`)],
      ["a section", () => page.goto(`${root}/home?settings=appearance`)],
      ["/settings", () => page.goto(`${root}/settings`)],
      ["/appearance", () => page.goto(`${root}/appearance`)],
    ];
    // The list sits under a section on a phone, so a section takes one step more there.
    const deep = (name: string) => phone && !["account menu", "address"].includes(name);
    for (const [name, open] of openings) {
      for (const close of ["x", "Escape", "Back"] as const) {
        await test.step(`${name} closed by ${close}`, async () => {
          await page.goto(`${root}/campaigns`);
          await page.goto(`${root}/home`);
          await open();
          await expect(popup).toBeVisible();
          if (close === "Back") {
            await page.goBack();
            if (deep(name)) {
              await expect(page).toHaveURL(/settings=home/);
              await page.goBack();
            }
          } else if (close === "Escape") await page.keyboard.press("Escape");
          else {
            // A phone section has a back arrow, not an X: that goes to the list, whose X closes.
            if (deep(name)) await popup.getByTestId("settings-back-bar").getByRole("button").first().click();
            await popup.getByRole("button", { name: /^Close/ }).first().click();
          }
          await expect(popup).toHaveCount(0);
          await at("home");
          await page.goBack();
          // An address typed over Home is its own visit, so Home is passed twice there.
          if (name !== "account menu") {
            await at("home");
            await page.goBack();
          }
          await at("campaigns");
        });
      }
    }
    // Section, list, closed, then away.
    await page.goto(`${root}/campaigns`);
    await page.goto(`${root}/home`);
    await fromMenu();
    await expect(popup).toBeVisible();
    await (phone ? popup.getByRole("button", { name: /^Plan and usage/ }) : popup.getByRole("button", { name: "Plan and usage", exact: true })).click();
    await expect(page).toHaveURL(/settings=plan/);
    await page.goBack();
    if (phone) {
      await expect(page).toHaveURL(/settings=home/);
      await page.goBack();
    }
    await expect(popup).toHaveCount(0);
    await at("home");
    await page.goBack();
    await at("campaigns");
  });
}

test("a phone Create form asks before Back drops what was typed, and Back closes the app grid", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const root = await ministry(page, "create-back");
  await page.goto(`${root}/campaigns`);
  await page.goto(`${root}/home`);
  const question = page.getByRole("alertdialog", { name: "Discard your changes?" });
  for (const [kind, form, field] of [["note", "note", "#qn-title"], ["task", "task", "input[name=title]"]] as const) {
    await page.locator("[data-phone-create]").click();
    await page.locator(`[data-create-kind="${kind}"]`).first().click();
    const sheet = page.locator(`[data-quick-create="${form}"]`);
    await sheet.locator(field).fill("Synthetic words");
    await page.goBack();
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Keep editing" }).click();
    await expect(sheet.locator(field)).toHaveValue("Synthetic words");
    await page.goBack();
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Discard" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  }
  const grid = page.locator("[data-app-grid]");
  await page.locator("[data-app-tools]").click();
  await expect(grid).toBeVisible();
  await page.goBack();
  await expect(grid).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`${root}/home$`));
  await page.goBack();
  await expect(page).toHaveURL(/\/campaigns$/);
});

test("after a reload on a closed sheet's entry, the first Back still leaves", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const root = await ministry(page, "reload-back");
  await page.goto(`${root}/campaigns`);
  await page.goto(`${root}/home`);
  await page.locator("[data-app-tools]").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-app-grid]")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("[data-app-tools]")).toBeVisible();
  await page.waitForTimeout(1000);
  await page.goBack();
  await expect(page).toHaveURL(/\/campaigns$/);
});

test("saves made while a form is open leave no dead Back presses", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const root = await ministry(page, "save-back");
  await page.goto(`${root}/crm/people`);
  await page.goto(`${root}/crm/tasks`);
  for (const title of ["First synthetic task", "Second synthetic task", "Third synthetic task"]) {
    await page.getByRole("button", { name: "Add task", exact: true }).first().click();
    const dialog = page.getByRole("dialog").filter({ has: page.locator("#qn-task-title") });
    await dialog.getByLabel("Title", { exact: true }).fill(title);
    await dialog.getByRole("button", { name: "Create task", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText(title).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/crm\/people$/);
});

test("free app: Back from Settings stays in the app, whether it opened as a page or as the pop-up", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `free-back-${randomUUID()}@example.invalid`);
  // A new account is asked a few things first; this one skips them.
  await page.goto("/account/welcome");
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.locator("[data-free-phone-header] [data-phone-identity]").first()).toBeVisible();
  await page.goto("/discover");
  await page.goto("/account/welcome");
  // The account sheet's Settings row opens the pop-up over Home: one Back closes it, the next one leaves.
  await (await openAccountMenu(page)).getByRole("button", { name: /^Settings/ }).click();
  await expect(page.getByRole("dialog", { name: "Settings", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/account\/welcome$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/discover/);
  // The pop-up on the profile page: section, list, closed, then away.
  await page.goto("/account/welcome");
  await page.goto("/profile?settings=appearance");
  const popup = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(popup).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/settings=home/);
  await page.goBack();
  await expect(popup).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/account\/welcome$/);
});
