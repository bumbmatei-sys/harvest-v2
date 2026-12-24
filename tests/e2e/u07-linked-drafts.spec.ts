import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// U07 linked drafts: from an event, make a newsletter draft; change the event; both sides say so and the draft stays as it was.
// Synthetic records only; nothing is sent. Screenshots go to U07_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const dir = process.env.U07_SHOTS ?? "audit-shots";

async function shots(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    const result = await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${width}-${mode}.png` });
  }
}

for (const width of [390, 1440]) {
  test(`a newsletter draft made from an event at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await mkdir(dir, { recursive: true });
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    // Nothing may fail or warn on the console, on any of the pages walked through.
    const errors: string[] = [];
    page.on("console", (entry) => { if (entry.type() === "error") errors.push(entry.text()); });
    page.on("pageerror", (error) => errors.push(error.message));
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 3 * 86_400_000;
    const event = { title: "Youth night", description: "Bring a friend.", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null, joinUrl: null,
      startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() };
    expect((await page.request.put(url, { headers: { origin }, data: { version: 0, ...event } })).ok()).toBe(true);

    await page.goto(`/workspaces/${tenant}/events/${id}`);
    // A draft event opens its editor; its drafts are behind the "Posts and emails" row.
    const card = page.locator("[data-event-drawer] [data-source-drafts]"), posts = page.locator("[data-event-row=posts]");
    await posts.click();
    await card.getByRole("button", { name: "Make a draft" }).click();
    await page.getByRole("menuitem", { name: "Newsletter" }).click();
    await page.waitForURL(/\/newsletter\/campaigns\//);
    const from = page.locator("[data-draft-origin]");
    await expect(from.getByText(/Youth night/).filter({ visible: true })).toBeVisible();
    // The event's words are in the email itself (the preview is below 1024px in a sheet).
    if (width > 1024) await expect(page.frameLocator('iframe[title="Email preview"]').first().locator("body")).toContainText("Bring a friend.");
    await expect(from.getByText("Source changed")).toHaveCount(0);
    const draft = page.url();
    // The email editor saves itself shortly after it opens; leave only once that is done.
    await page.waitForTimeout(2_500);
    await page.waitForLoadState("networkidle");

    expect((await page.request.put(url, { headers: { origin }, data: { version: 1, ...event, description: "Bring two friends." } })).ok()).toBe(true);
    await page.goto(draft);
    await expect(from.getByRole("button", { name: "Source changed" })).toBeVisible();
    await shots(page, "u07-draft-origin", width);
    // The drawer shows old and new; Keep my draft hides the notice and Undo brings it back.
    await from.getByRole("button", { name: "Source changed" }).click();
    const drawer = page.locator("[data-source-change]");
    await expect(drawer.locator("del")).toHaveText("Bring a friend.");
    await expect(drawer.locator("ins")).toHaveText("Bring two friends.");
    await shots(page, "u07-source-changed", width);
    await drawer.getByRole("button", { name: "Keep my draft" }).click();
    await expect(drawer.getByRole("status")).toHaveText("Draft kept");
    await drawer.getByRole("button", { name: "Undo" }).click();
    await expect(drawer.getByRole("button", { name: "Use the new text" })).toBeVisible();
    // The email editor's own first save can clash with the load (it then asks for a reload, and nothing is offered over it): load until it is at rest.
    await expect(async () => {
      if (!(await drawer.getByRole("button", { name: "Use the new text" }).isEnabled({ timeout: 4_000 }))) {
        await page.reload();
        await from.getByRole("button", { name: "Source changed" }).click();
        await expect(drawer.getByRole("button", { name: "Use the new text" })).toBeEnabled({ timeout: 8_000 });
      }
      await drawer.getByRole("button", { name: "Use the new text" }).click({ timeout: 2_000 });
    }).toPass({ timeout: 60_000 });
    await expect(drawer.getByRole("status")).toHaveText("New text used");
    // The editor comes back with the new words, then the event changes once more for the pictures of its own page.
    await drawer.getByRole("button", { name: "Done" }).click();
    await expect(from.getByText(/Youth night/).filter({ visible: true })).toBeVisible();
    await expect(from.getByRole("button", { name: "Source changed" })).toHaveCount(0);
    if (width > 1024) await expect(page.frameLocator('iframe[title="Email preview"]').first().locator("body")).toContainText("Bring two friends.");
    expect((await page.request.put(url, { headers: { origin }, data: { version: 2, ...event, description: "Bring three friends." } })).ok()).toBe(true);
    await page.goto(`/workspaces/${tenant}/events/${id}`);
    await posts.click();
    await expect(card.locator("[data-draft-row='newsletter']").getByRole("button", { name: "Source changed" })).toBeVisible();
    await card.scrollIntoViewIfNeeded();
    await shots(page, "u07-draft-source", width);
    expect(errors).toEqual([]);
  });
}

test("with no connected account a social draft is still there to read, change and save, and unsaved words are not lost", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const id = randomUUID(), url = `/api/workspaces/${tenant}/events/${id}`, start = Date.now() + 3 * 86_400_000;
  const event = { title: "Youth night", description: "Bring a friend.", timeZone: "Europe/Bucharest", capacity: null, reminderMinutes: null, joinUrl: null,
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 5_400_000).toISOString() };
  expect((await page.request.put(url, { headers: { origin }, data: { version: 0, ...event } })).ok()).toBe(true);
  const made = await page.request.post(`/api/workspaces/${tenant}/linked-drafts`, { headers: { origin }, data: { source: "event", sourceId: id, target: "social", requestId: randomUUID() } });
  expect(made.ok()).toBe(true);
  await page.goto((await made.json()).href as string);
  const words = page.getByRole("textbox", { name: "Post" });
  await expect(words).toHaveValue(/Bring a friend\./);
  await expect(page.getByRole("link", { name: "Connect an account" })).toBeVisible();
  expect((await page.request.put(url, { headers: { origin }, data: { version: 1, ...event, description: "Bring two friends." } })).ok()).toBe(true);
  await page.reload();
  await expect(words).toHaveValue(/Bring a friend\./);
  await words.fill(`${await words.inputValue()}\n\nMy own ending.`);
  const changed = page.locator("[data-draft-origin]").getByRole("button", { name: "Source changed" });
  const drawer = page.locator("[data-source-change]");
  await changed.click();
  // Unsaved words come first: nothing that would load the page again is offered over them.
  await expect(drawer.getByRole("button", { name: "Use the new text" })).toBeDisabled();
  await expect(drawer.getByText("Save your changes first")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Draft saved." })).toBeVisible();
  await changed.click();
  await expect(drawer.getByText("In your draft")).toBeVisible();
  await expect(drawer.getByText("Now in the event")).toBeVisible();
  await drawer.getByRole("button", { name: "Use the new text" }).click();
  await drawer.getByRole("button", { name: "Done" }).click();
  await expect(words).toHaveValue(/Bring two friends\.[\s\S]*My own ending\./);
});
