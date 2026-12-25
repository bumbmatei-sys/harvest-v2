import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { signIn } from "./helpers/session";
import { discoverAdmin } from "./helpers/discover";

// /platform is the way into the staff pages: the neutral 404 for everyone else, and a reviewer is not offered the two admin-only pages.
test("the staff home: 404 for a visitor and a member of the public; a reviewer sees no Church listings or Directory reports", async ({ page }) => {
  test.setTimeout(300_000);
  expect((await page.goto("/platform"))!.status()).toBe(404);
  const email = `staff-home-${randomUUID()}@example.test`;
  await signIn(page, email);
  expect((await page.goto("/platform"))!.status()).toBe(404);
  const admin = await discoverAdmin();
  try {
    await admin.grantStaff(email, "reviewer");
    await page.goto("/platform");
    await expect(page.getByRole("heading", { level: 1, name: "Staff pages" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Discover review" })).toHaveAttribute("href", "/platform/discover");
    await expect(page.getByRole("link", { name: "Church listings" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Directory reports" })).toHaveCount(0);
    // Every page offered opens: no row leads to a 404.
    const links = await page.locator("main a").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")!));
    expect(links.length).toBeGreaterThan(0);
    for (const href of links) expect((await page.request.get(href)).status(), href).toBe(200);
  } finally { await admin.end(); }
});
