import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A tool used for the first time shows its drawing and one main button (founder, 23 Dec 2026).
test("Projects (phone and desktop), Fundraising (desktop) and Tasks show a drawing or a main button when empty", async ({ page }) => {
  test.setTimeout(400_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/workspaces/${tenant}/campaigns`);
    await expect(empty, `projects ${width}`).toHaveCount(1);
    await expect(empty.locator('svg[data-illustration="emptyList"]'), `projects ${width}`).toBeVisible();
    await expect(empty.getByRole("link", { name: "New campaign" }), `projects ${width}`).toBeVisible();
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/workspaces/${tenant}/giving/fundraising`);
    await expect(empty, `fundraising ${width}`).toHaveCount(1);
    await expect(empty.locator('svg[data-illustration="emptyGiving"]'), `fundraising ${width}`).toBeVisible();
    await expect(empty.getByRole("button", { name: "New fundraising campaign" }), `fundraising ${width}`).toBeVisible();
    await expect(empty.getByRole("button"), `fundraising ${width}`).toHaveCount(1);
  }
  // "Add task" on the empty Tasks page is the main button, like the others.
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  await expect(empty.getByRole("button", { name: "Add task" })).toHaveAttribute("data-variant", "default");
});

test("both Connect tabs show the same first-time screen: a drawing, a title and one button", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const empty = page.locator('[data-slot="empty"]').filter({ visible: true });
  const looks: string[] = [];
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, drawing] of [["/account/connect", "emptyMessages"], ["/account/communities", "emptyCommunity"]]) {
      await page.goto(path);
      await expect(empty, `${path} ${width}`).toHaveCount(1);
      await expect(empty.locator(`svg[data-illustration="${drawing}"]`), `${path} ${width}`).toBeVisible();
      await expect(empty.getByRole("link", { name: "Explore communities" }).or(empty.getByRole("link", { name: "Explore" })), `${path} ${width}`).toBeVisible();
      // No outer box around it, on the desktop either.
      await expect(empty, `${path} ${width}`).toHaveCSS("border-top-width", "0px");
      await page.screenshot({ path: `audit-shots/${drawing}-${width}.png` });
      // One look: the two buttons are the same size, and a full tap target on a phone.
      const button = empty.locator('[data-slot="empty-content"] a');
      looks.push(await button.evaluate((node) => `${window.innerWidth} ${Math.round(node.getBoundingClientRect().height)} ${getComputedStyle(node).fontSize}`));
    }
  }
  expect(looks[1]).toBe(looks[0]);
  expect(looks[3]).toBe(looks[2]);
  expect(Number(looks[0].split(" ")[1])).toBeGreaterThanOrEqual(44);
});
