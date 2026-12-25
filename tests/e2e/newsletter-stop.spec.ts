import { mkdir } from "node:fs/promises";
import { expect, test } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { settleForAxe } from "./helpers/settle";
import { kitScale } from "./helpers/kit-shots";

// The page behind the unsubscribe link in an email. The database rules are covered by the integration tests; here the answers are stubbed,
// except for the redirect and the dead link, which run against the real server.
test.use({ actionTimeout: 30000, reducedMotion: "reduce", deviceScaleFactor: kitScale });
const evidence = "docs/screenshots/newsletter-stop";
const token = `${"a".repeat(43)}.${"b".repeat(43)}`;
const view = { scope: "list", hint: "m•••@example.org", ministry: "Grace Church", list: "Weekly news", visit: "http://localhost/@grace", again: "http://localhost/subscribe/weekly" };

test("stop newsletter emails: the link changes nothing until the button, then offers the way back", async ({ page }) => {
  test.setTimeout(300000);
  await mkdir(evidence, { recursive: true });
  const posts: Record<string, unknown>[] = [];
  let stopped = false;

  // The link in an email goes to the page, with the token moved out of what a server sees.
  const hop = await page.request.get(`/api/newsletter/unsubscribe?token=${token}`, { maxRedirects: 0 });
  expect(hop.status()).toBe(303);
  expect(hop.headers().location).toBe(`/newsletter/unsubscribe#token=${token}`);

  // A dead link (real server): a plain page with a way on.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/api/newsletter/unsubscribe?token=${token}`);
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to the home page" })).toBeVisible();
  expect(page.url()).not.toContain(token);
  await page.screenshot({ path: `${evidence}/gone-phone-light.png`, fullPage: true });

  await page.route("**/api/newsletter/unsubscribe", async (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    if (body.view) return route.fulfill({ json: { view: stopped ? null : view } });
    stopped = true;
    return route.fulfill({ status: 202, json: { accepted: true } });
  });

  async function pictures(name: string) {
    for (const [label, width, height] of [["phone", 390, 844], ["computer", 1440, 900]] as const) for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.setViewportSize({ width, height });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: `${evidence}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 390, height: 844 });
  }

  await page.goto("about:blank");
  await page.goto(`/newsletter/unsubscribe#token=${token}`);
  await expect(page.getByRole("heading", { name: "Stop these emails?" })).toBeVisible();
  await expect(page.getByText("m•••@example.org")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /This newsletter/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Everything from Grace Church/ })).not.toBeChecked();
  expect(posts.filter((body) => !body.view)).toEqual([]);
  await pictures("ask");

  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  await expect(page.getByText("You won't get Weekly news any more.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Visit Grace Church" })).toHaveAttribute("href", view.visit);
  await expect(page.getByRole("link", { name: "Subscribe again" })).toHaveAttribute("href", view.again);
  expect(posts.filter((body) => !body.view)).toEqual([{ scope: "list", token }]);
  await pictures("done");

  // Ticking "Everything" sends the one action that stops everything.
  stopped = false; posts.length = 0;
  await page.goto("about:blank");
  await page.goto(`/newsletter/unsubscribe#token=${token}`);
  await page.getByRole("checkbox", { name: /Everything from Grace Church/ }).click();
  await page.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(page.getByText("You won't get emails from Grace Church any more.")).toBeVisible();
  expect(posts.filter((body) => !body.view)).toEqual([{ everything: true, token }]);
});
