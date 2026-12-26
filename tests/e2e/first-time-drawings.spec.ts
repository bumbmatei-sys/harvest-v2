import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { showAds } from "./helpers/ads";
import { settleForAxe } from "./helpers/settle";

// The first time a tool is empty it shows its drawing with buttons of one size (founder, 23 Dec 2026): People, Files and Events, phone and desktop.
test("People, Files and Events show their drawing, with one button size", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  const looks: string[] = [];
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, drawing] of [["crm/people", "emptyPeople"], ["files", "emptyFiles"], ["events", "emptyEvents"]]) {
      await page.goto(`/workspaces/${tenant}/${path}`);
      await expect(empty.locator(`svg[data-illustration="${drawing}"]`), `${path} ${width}`).toBeVisible();
      // Events: the same shared empty state as the others, with no grid of tilted cards behind it.
      if (path === "events") for (const mode of ["light", "dark"] as const) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
        await settleForAxe(page);
        await page.screenshot({ path: `audit-shots/events-empty-${width}-${mode}.png` });
      }
      if (width !== 390) continue;
      const found = await empty.locator('[data-slot="empty-content"] :is(a, button)').evaluateAll((nodes) => nodes.map((node) => `${Math.round(node.getBoundingClientRect().height)} ${getComputedStyle(node).fontSize}`));
      expect(found.length, path).toBeGreaterThan(0);
      looks.push(...found.map((look) => `${path}: ${look}`));
    }
  }
  // Every button on the three phone screens: 44px and one letter size.
  expect(new Set(looks.map((look) => look.split(": ")[1])).size, looks.join(", ")).toBe(1);
  expect(looks[0]).toContain(": 44 ");
  await page.goto(`/workspaces/${tenant}/files`);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toBeVisible();
  await expect(empty).toHaveCSS("border-top-width", "0px");
});

// The screens that showed only an icon the first time (founder approved the drawings, 24 Dec 2026): phone and computer, light and dark, with axe.
test("notes, saved, prayer, notifications, calendar, serving, purchases, tasks, reports and social accounts each show their drawing", async ({ page }) => {
  test.setTimeout(900_000);
  await signIn(page);
  await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Member", locale: null, cityRegion: null } });
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const screens = [["/account/notes", "emptyNotes"], ["/account/saved", "emptySaved"], ["/account/prayer", "emptyPrayer"], ["/account/notifications", "emptyNotifications"],
    ["/account/calendar", "emptyEvents"], ["/account/serving", "emptyServing"], ["/account/purchases", "emptyPurchases"], [`/workspaces/${tenant}/crm/tasks?assignee=any`, "emptyTasks"],
    [`/workspaces/${tenant}/crm/reports?report=overview`, "emptyChart"], [`/workspaces/${tenant}/social/analytics`, "emptyConnect"]] as const;
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const [path, drawing] of screens) {
      await page.goto(path);
      const picture = page.locator(`svg[data-illustration="${drawing}"]`).filter({ visible: true }).first();
      await expect(picture, `${path} ${width}`).toBeVisible();
      // On a computer the drawing stands alone: no dashed box around it.
      if (width === 1280 && ["emptyNotes", "emptyPrayer", "emptyNotifications", "emptyServing", "emptyPurchases", "emptySaved"].includes(drawing))
        await expect(page.locator('[data-slot="empty"]').filter({ visible: true }).filter({ has: picture }), path).toHaveCSS("border-top-width", "0px");
      if (drawing === "emptyNotes") {
        // Said once; on a phone with its own button under the words.
        await expect(page.getByText("No notes yet").filter({ visible: true })).toHaveCount(1);
        if (width === 390) await expect(page.locator('[data-slot="empty"]').filter({ visible: true }).getByRole("button", { name: "New note" })).toBeVisible();
      }
      // Serving keeps no tile of its own, and is still the selected tool in the bottom bar while it is open.
      if (drawing === "emptyServing" && width === 390) await expect(page.locator("[data-app-tools][data-dock-chosen]")).toBeVisible();
      for (const mode of ["light", "dark"] as const) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
        await settleForAxe(page);
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((violation) => violation.id), `${path} ${width} ${mode}`).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
    }
  }
});

test("an empty Projects and calendar offer the next step on a phone, and Volunteers draws at full size", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  await page.goto(`/workspaces/${tenant}/campaigns`);
  await expect(empty.getByRole("link", { name: "New project" })).toHaveAttribute("href", `/workspaces/${tenant}/campaigns/new`);
  await page.goto(`/workspaces/${tenant}/calendar`);
  await expect(empty.getByRole("link", { name: "Add event" })).toBeVisible();
  await page.goto(`/workspaces/${tenant}/volunteers`);
  await expect(empty.locator('svg[data-illustration="emptyServing"]')).toHaveAttribute("data-size", "md");
});

test("ads, newsletter statistics and waiting show the second set of drawings, phone and computer, light and dark", async ({ page }) => {
  test.setTimeout(600_000);
  await signIn(page);
  await showAds(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    for (const [path, drawing] of [["social/ads", "emptyAds"], ["newsletter/analytics", "emptyNewsletter"], ["connect/waiting", "emptyWaiting"]]) {
      await page.goto(`/workspaces/${tenant}/${path}`);
      // The first page of a run is still being prepared by the server: give each one time.
      await expect(page.locator(`svg[data-illustration="${drawing}"]`).filter({ visible: true }).first(), `${path} ${width}`).toBeVisible({ timeout: 60_000 });
      if (path === "newsletter/analytics") { await expect(page.getByRole("link", { name: "New newsletter" })).toBeVisible(); await expect(page.getByTestId("report-stat")).toHaveCount(0); }
      // On a phone the menu stands in the header row with Back and the title, and the one main button is round and as wide as the screen allows.
      if (path === "social/ads" && width === 390) {
        const header = page.locator("header").filter({ has: page.getByRole("button", { name: "Back" }).or(page.getByRole("link", { name: "Back" })) });
        await expect(header.getByRole("button", { name: "More actions" })).toBeVisible();
        expect((await header.boundingBox())!.width, "the header is the screen's width").toBe(390);
        const main = (await page.getByRole("link", { name: "Connect social accounts" }).boundingBox())!;
        expect(main.width).toBeGreaterThan(280);
        expect(await page.getByRole("link", { name: "Connect social accounts" }).evaluate((node) => parseFloat(getComputedStyle(node).borderRadius))).toBeGreaterThan(20);
      }
      for (const mode of ["light", "dark"] as const) {
        await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
        await settleForAxe(page);
        expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.map((violation) => violation.id), `${path} ${width} ${mode}`).toEqual([]);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} ${width}`).toBeLessThanOrEqual(0);
    }
  }
});
