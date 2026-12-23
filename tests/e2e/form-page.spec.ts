import AxeBuilder from "@axe-core/playwright";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The visitor's screen of a published form at /f/<slug>. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });

test("a published form is a page a visitor can send; anything else says only that it is not available", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Door Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/crm/forms`;
  const { id } = await (await page.request.post(api, { headers, data: { template: "contact", destination: { type: "people" } } })).json();
  const slug = `door-${Date.now().toString(36)}`;
  const { form: { definition } } = await (await page.request.get(`${api}/${id}`)).json();
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "publish", slug, revision: definition.revision } })).ok()).toBe(true);

  const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.42" } });
  const visitor = await guest.newPage();
  await visitor.goto(`/f/${slug}`);
  const form = visitor.locator("[data-hosted-form]");
  await expect(form).toContainText("Synthetic Door Church");
  await expect(form.getByRole("heading", { name: "Contact" })).toBeVisible();
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await settleForAxe(visitor);
  expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  await form.getByLabel("Name").fill("Synthetic Guest");
  await form.getByLabel("Email").fill("guest@example.test");
  await form.getByLabel("Message").fill("We would like to visit.");
  await form.getByRole("checkbox").check();
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByText("We received your response.")).toBeVisible();

  // Unknown, unpublished and gated answers look the same.
  await visitor.goto("/f/no-such-form-here");
  await expect(visitor.locator("[data-form-unavailable]")).toHaveText("This form is not available.");
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "retire" } })).ok()).toBe(true);
  await visitor.goto(`/f/${slug}`);
  await expect(visitor.locator("[data-form-unavailable]")).toHaveText("This form is not available.");
  await guest.close();
});
