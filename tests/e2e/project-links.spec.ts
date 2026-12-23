import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The "Linked" section (U02-04), from a project and from a person, with made-up records: add through the picker, remove and undo.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

async function pictures(page: Page, name: string) {
  const section = page.locator("[data-linked-records]");
  for (const width of [390, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await section.scrollIntoViewIfNeeded();
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).include("[data-linked-records]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `${name} ${width} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${width} overflow`).toBe(true);
      await page.screenshot({ path: `audit-shots/links-${name}-${width}-${mode}.png` });
    }
  }
}

test("link records to a project and a project to a person, then remove and undo", async ({ page }) => {
  test.setTimeout(420_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page, `links-owner-${randomUUID()}@example.invalid`);
  const post = async (url: string, data: unknown, headers: Record<string, string> = {}) => {
    const response = await page.request.post(url, { headers: { origin, ...headers }, data });
    expect(response.ok(), url).toBe(true);
    return response.json() as Promise<{ id: string; tenantId: string }>;
  };
  const tenant = (await post("/api/workspaces", { name: "Synthetic Linking Church", audience: "church" })).tenantId;
  const api = `/api/workspaces/${tenant}`, root = `/workspaces/${tenant}`;
  const project = (await post(`${api}/campaigns`, { name: "Winter outreach", type: "conference" }, { "Idempotency-Key": randomUUID() })).id;
  const person = (await post(`${api}/contacts`, { name: "Synthetic speaker" })).id;
  const doc = (await post(`${api}/docs`, { title: "Run sheet" })).id;
  const event = randomUUID(), startsAt = new Date(Date.now() + 7 * 86_400_000), endsAt = new Date(startsAt.getTime() + 3_600_000);
  expect((await page.request.put(`${api}/events/${event}`, { headers: { origin }, data: { version: 0, title: "Volunteer evening", timeZone: "UTC", startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() } })).ok()).toBe(true);

  await page.goto(`${root}/campaigns/${project}`);
  const section = page.locator("[data-linked-records]");
  await expect(section).toContainText("Nothing linked yet");
  await pictures(page, "project-empty");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [kind, label] of [["Person", "Synthetic speaker"], ["Document", "Run sheet"]] as const) {
    await section.getByRole("button", { name: "Add link", exact: true }).click();
    await page.getByRole("dialog").getByLabel("What to link").selectOption({ label: kind });
    await page.getByRole("option", { name: label }).click();
    await expect(section.getByRole("link", { name: label })).toBeVisible();
  }
  // With nobody left to pick, the picker still offers "New person" (founder: a picker never ends in "none yet").
  await section.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByRole("dialog").getByLabel("What to link").selectOption({ label: "Person" });
  await expect(page.getByRole("option", { name: "New person" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Synthetic speaker" })).toHaveCount(0);
  await settleForAxe(page);
  await page.screenshot({ path: "audit-shots/picker-new-390.png" });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await section.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByRole("dialog").getByLabel("What to link").selectOption({ label: "Person" });
  await expect(page.getByRole("option", { name: "New person" })).toBeVisible();
  await settleForAxe(page);
  await page.screenshot({ path: "audit-shots/picker-new-1440.png" });
  // It is the first row, right under the search, and takes what was typed as the name; the new person comes back linked.
  await page.getByRole("dialog").getByPlaceholder("Search…").fill("Maria");
  await expect(page.getByRole("dialog").getByRole("listbox").getByRole("option").first()).toHaveText("New person: Maria");
  await page.getByRole("option", { name: "New person: Maria" }).click();
  await expect(page.getByRole("dialog").getByLabel("Full name")).toHaveValue("Maria");
  await page.getByRole("dialog").getByRole("button", { name: "Save person" }).click();
  await expect(page.getByText("Maria added and linked")).toBeVisible();
  await expect(section.getByRole("link", { name: "Maria" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await section.getByRole("button", { name: "Actions for Run sheet" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(section.getByRole("link", { name: "Run sheet" })).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(section.getByRole("link", { name: "Run sheet" })).toBeVisible();
  await pictures(page, "project");
  for (const [width, height] of [[390, 844], [1280, 900]] as const) {
    await page.setViewportSize({ width, height });
    await section.getByRole("button", { name: "Add link", exact: true }).click();
    await expect(page.getByRole("dialog").getByRole("combobox").first()).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include("[data-linked-add]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `add ${width}`).toEqual([]);
    for (const mode of ["light", "dark"] as const) {
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await page.screenshot({ path: `audit-shots/links-add-${width}-${mode}.png` });
    }
    await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  // The same link from the person's side.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/crm/people/${person}`);
  await expect(section.getByRole("link", { name: "Winter outreach" })).toBeVisible();
  await section.getByRole("button", { name: "Actions for Winter outreach" }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect(section).toContainText("Nothing linked yet");
  await section.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByRole("option", { name: "Winter outreach" }).click();
  await expect(section.getByRole("link", { name: "Winter outreach" })).toBeVisible();
  await pictures(page, "person");

  // The same link from the event: add the project there, then read it from the document's menu.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${root}/events/${event}`);
  await section.getByRole("button", { name: "Add link", exact: true }).click();
  await page.getByRole("option", { name: "Winter outreach" }).click();
  await expect(section.getByRole("link", { name: "Winter outreach" })).toBeVisible();
  await page.keyboard.press("Escape");
  await pictures(page, "event");
  // Scrolled on a phone: the step bar sits against the header, with no text showing between them.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await section.scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 400);
    await settleForAxe(page);
    await page.screenshot({ path: `audit-shots/links-event-scrolled-390-${mode}.png` });
  }

  for (const [width, mode] of [[1280, "light"], [390, "dark"]] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(`${root}/docs/${doc}`);
    await page.getByRole("button", { name: "Doc settings" }).filter({ visible: true }).first().click();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    const card = page.locator("[data-doc-projects]");
    await expect(card.getByRole("link", { name: "Winter outreach" })).toBeVisible();
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).include("[data-doc-projects] [data-linked-records]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations, `doc ${width}`).toEqual([]);
    await page.screenshot({ path: `audit-shots/links-doc-${width}-${mode}.png` });
  }
});
