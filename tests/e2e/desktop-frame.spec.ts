import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The desktop frame (founder, 22 Dec 2026), in both apps: a short page has no scrollbar, and every rail item is reachable (the list scrolls with a soft fade at an edge only while there is more that way).
const sizes = [{ width: 1024, height: 700 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }];

test("desktop frame: short pages fit the screen and the whole rail is reachable", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize(sizes[0]!);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const community = await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers, data: { name: "Bible Study", slug: `frame-${Date.now()}` } })).json();
  const current = await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${community.id}/publish`, { headers, data: { version: current.version, published: true } })).ok()).toBe(true);
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const path of [`/workspaces/${tenant}/crm/people`, "/account/communities", "/account/learning", `/communities/${community.slug}/forum`]) {
      await page.goto(path);
      await expect(page.locator("[data-app-frame]")).toBeVisible();
      await page.waitForTimeout(2_500);
      expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), `${path} ${size.height} scrolls`).toBeLessThanOrEqual(0);
      // Every entry shows its name, and the last one can be scrolled fully into view above the account button.
      if (path.startsWith("/account") || path.startsWith("/communities")) {
        const list = page.locator('[data-slot="sidebar-content"] [data-scroll-fade]');
        for (const link of await list.getByRole("link").all()) {
          await link.focus();
          await expect.poll(async () => {
            const area = (await list.boundingBox())!, box = (await link.boundingBox())!;
            return box.y >= area.y - 1 && box.y + box.height <= area.y + area.height + 1;
          }, { message: `${path} ${size.height} ${await link.innerText()}` }).toBe(true);
          expect((await link.innerText()).trim().length).toBeGreaterThan(1);
        }
      }
    }
  }
  // Every community tab is a sheet in the page colour, apart from the frame, light and dark.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/communities/${community.slug}/forum`);
  const tabs = await page.locator('[data-slot="sidebar-content"] [data-scroll-fade]').getByRole("link").evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect(tabs.length).toBeGreaterThan(3);
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const tab of tabs) {
      await page.goto(tab);
      await expect(page.locator("#community-main")).toBeAttached();
      await page.waitForTimeout(1_500);
      // The colour behind a point of the sheet: the first painted background from the element there upwards.
      const colours = await page.evaluate(() => {
        const behind = (x: number, y: number) => { let at: Element | null = document.elementFromPoint(x, y); while (at) { const colour = getComputedStyle(at).backgroundColor; if (colour !== "rgba(0, 0, 0, 0)") return colour; at = at.parentElement; } return ""; };
        const inset = document.querySelector("[data-community-inset]")!.getBoundingClientRect(), frame = getComputedStyle(document.querySelector("[data-app-frame]")!).backgroundColor;
        return { frame, header: behind(inset.left + inset.width / 2, inset.top + 4), foot: behind(inset.left + 4, innerHeight - 20) };
      });
      expect(colours.header, `${tab} ${scheme} header`).not.toBe(colours.frame);
      expect(colours.foot, `${tab} ${scheme} page`).not.toBe(colours.frame);
    }
  }
  await page.emulateMedia({ colorScheme: "light" });
  // On a low screen the fade shows only at the edge that has more.
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(`/communities/${community.slug}/forum`);
  const list = page.locator('[data-slot="sidebar-content"] [data-scroll-fade]');
  await list.evaluate((box) => box.scrollTo(0, 0));
  await expect(list).toHaveAttribute("data-fade-end", "true");
  await expect(list).not.toHaveAttribute("data-fade-start", "true");
  await list.evaluate((box) => box.scrollTo(0, box.scrollHeight));
  await expect(list).toHaveAttribute("data-fade-start", "true");
  await expect(list).not.toHaveAttribute("data-fade-end", "true");
  // The phone's ••• button never shows from 1024px.
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/workspaces/${tenant}/crm/tasks`);
    await expect(page.locator("#main-content h1").first()).toBeAttached();
    await page.waitForTimeout(1_500);
    await expect(page.locator("[data-phone-more]:visible")).toHaveCount(0);
  }
});
