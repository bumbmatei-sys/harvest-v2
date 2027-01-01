import AxeBuilder from "@axe-core/playwright";
import { expect as check, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// The visitor's screen of a published form at /f/<slug>. Synthetic data only.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });

test("a published form is a page a visitor can send, twice; then thank you; anything else says only that it is not open", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Synthetic Door Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}/crm/forms`;
  const { id } = await (await page.request.post(api, { headers, data: { template: "visitor", destination: { type: "people" } } })).json();
  const slug = `door-${Date.now().toString(36)}`;
  let { definition } = await (await page.request.get(`${api}/${id}`)).json();
  definition.settings.showResubmit = true;
  expect((await page.request.put(`${api}/${id}`, { headers, data: { definition, revision: definition.revision } })).ok()).toBe(true);
  ({ definition } = await (await page.request.get(`${api}/${id}`)).json());
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "publish", slug, revision: definition.revision } })).ok()).toBe(true);

  const guest = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: "dark", extraHTTPHeaders: { "x-forwarded-for": "198.51.100.42" } });
  const visitor = await guest.newPage();
  const axe = async () => { await settleForAxe(visitor); expect((await new AxeBuilder({ page: visitor }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]); };
  // Loading: the shape of the form, while it is on its way.
  await visitor.route(`**/api/f/${slug}`, async (route) => { await new Promise((resolve) => setTimeout(resolve, 2000)); await route.continue(); }, { times: 1 });
  await visitor.goto(`/f/${slug}`);
  await expect(visitor.getByRole("status", { name: "Loading the form" })).toBeVisible();
  const form = visitor.locator("[data-hosted-form]");
  await expect(form).toContainText("Synthetic Door Church");
  await expect(form.getByRole("heading", { name: "Visitor card" })).toBeVisible();
  // The browser tab says whose form this is.
  await expect(visitor).toHaveTitle("Visitor card · Synthetic Door Church");
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // The whole address follows the device.
  await expect(visitor.locator("html")).toHaveClass(/dark/);
  await axe();
  await visitor.emulateMedia({ colorScheme: "light" });
  await visitor.reload();
  await expect(form).toBeVisible();
  await expect(visitor.locator("html")).not.toHaveClass(/dark/);
  await axe();
  await shot("form");
  const send = async (name: string) => {
    await form.getByLabel("Name").fill(name);
    await form.getByLabel("Email").fill("guest@example.test");
    await form.getByRole("checkbox", { name: "I agree to the use of my details" }).check();
    await visitor.waitForTimeout(1100);
    await form.getByRole("button", { name: "Submit" }).click();
  };
  await send("Synthetic Guest");
  const done = visitor.locator("[data-form-done]");
  const title = visitor.getByRole("heading", { name: "Thank you, Synthetic" });
  await expect(title).toBeFocused();
  await expect(done).toContainText("Synthetic Door Church has your answers.");
  // No published page: nothing to visit, and nothing of the form is left.
  await expect(visitor.getByRole("link", { name: "Visit our page" })).toHaveCount(0);
  await expect(visitor.getByRole("textbox")).toHaveCount(0);
  await axe();
  await shot("thanks");
  // A second response goes through: it gets its own proof.
  await visitor.getByRole("button", { name: "Fill in again" }).click();
  await expect(form.getByLabel("Name")).toHaveValue("");
  await send("Second Guest");
  await expect(visitor.getByRole("heading", { name: "Thank you, Second" })).toBeVisible();
  expect((await (await page.request.get(`${api}/${id}`)).json()).responseCount).toBe(2);

  // With a published page, the thank-you screen leads there.
  await visitor.route(`**/api/f/${slug}`, async (route) => { const response = await route.fetch({ maxRetries: 1 }); await route.fulfill({ response, json: { ...await response.json(), ministry: { handle: "synthetic-door", kind: "church", city: "Valletta", logo: false } } }); });
  await visitor.reload();
  await send("Third Guest");
  await expect(visitor.getByRole("link", { name: "Visit our page" })).toHaveAttribute("href", "/@synthetic-door");
  await expect(visitor.locator("[data-form-ministry]")).toContainText("Church in Valletta");
  await axe();
  await shot("thanks-page");
  await visitor.unroute(`**/api/f/${slug}`);

  // Published again while someone is filling it in: the answers stay and are sent. (Each part is its own visitor: one may send five times a minute.)
  const newVisitor = (last: number) => guest.setExtraHTTPHeaders({ "x-forwarded-for": `198.51.100.${last}` });
  await newVisitor(43);
  const republish = async (change: (next: typeof definition) => void) => {
    ({ definition } = await (await page.request.get(`${api}/${id}`)).json());
    change(definition);
    expect((await page.request.put(`${api}/${id}`, { headers, data: { definition, revision: definition.revision } })).ok()).toBe(true);
    ({ definition } = await (await page.request.get(`${api}/${id}`)).json());
    expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "publish", slug, revision: definition.revision } })).ok()).toBe(true);
  };
  await visitor.reload();
  await form.getByLabel("Name").fill("Sunday Visitor");
  await republish((next) => { next.title = "Visitor card, corrected"; });
  await send("Sunday Visitor");
  await expect(visitor.getByRole("heading", { name: "Thank you, Sunday" })).toBeVisible();
  // A question taken away and new consent words: shown first, the answers kept, only the box empty.
  await visitor.reload();
  await form.getByLabel("Name").fill("Patient Visitor");
  await form.getByLabel("Email").fill("guest@example.test");
  await form.getByLabel("Phone").fill("+12025550123");
  const consent = form.getByRole("checkbox", { name: "I agree to the use of my details" });
  await consent.check();
  await republish((next) => { next.blocks = next.blocks.filter((block: { mapTo: string | null }) => block.mapTo !== "phone"); next.blocks.at(-1).text = "We keep your details to answer you, and no longer."; });
  await visitor.waitForTimeout(1100);
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(form.getByRole("alert")).toContainText("This form has changed");
  await expect(form.getByLabel("Name")).toHaveValue("Patient Visitor");
  await expect(form.getByLabel("Phone")).toHaveCount(0);
  await expect(consent).not.toBeChecked();
  await consent.check();
  await visitor.waitForTimeout(1100);
  await form.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you, Patient" })).toBeVisible();

  // The editor's preview on a phone shows the ministry and the form's title, as the page does.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/workspaces/${tenant}/crm/forms/${id}`);
  await page.getByRole("navigation", { name: "Form views" }).getByRole("button", { name: "Preview", exact: true }).click();
  const shownInEditor = page.locator("[data-preview-tab]");
  await expect(shownInEditor.getByText("Synthetic Door Church", { exact: true })).toBeVisible();
  // (A hidden title would still be "visible" to the browser as a 1px box.)
  if (process.env.HARVEST_E2E_SHOTS) await page.screenshot({ path: `${process.env.HARVEST_E2E_SHOTS}/editor-preview-390.png` });
  expect((await shownInEditor.getByRole("heading", { level: 1 }).boundingBox())!.height).toBeGreaterThan(20);

  // With the switch off, no second response is offered.
  await newVisitor(44);
  ({ definition } = await (await page.request.get(`${api}/${id}`)).json());
  definition.settings.showResubmit = false;
  expect((await page.request.put(`${api}/${id}`, { headers, data: { definition, revision: definition.revision } })).ok()).toBe(true);
  ({ definition } = await (await page.request.get(`${api}/${id}`)).json());
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "publish", slug, revision: definition.revision } })).ok()).toBe(true);
  await visitor.reload();
  await send("Fourth Guest");
  await expect(visitor.getByRole("heading", { name: "Thank you, Fourth" })).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Fill in again" })).toHaveCount(0);

  // Too many tries is one more line on the same screen.
  await visitor.route(`**/api/f/${slug}`, (route) => route.fulfill({ status: 429, json: { error: "rate_limited" } }));
  await visitor.reload();
  const closed = visitor.locator("[data-form-unavailable]");
  await expect(closed).toContainText("Try again in a few minutes");
  await visitor.unroute(`**/api/f/${slug}`);
  // Unknown and retired answers look the same, and name nobody.
  await visitor.goto("/f/no-such-form-here");
  await expect(closed.getByRole("heading", { name: "This form isn’t open" })).toBeFocused();
  const unknown = await visitor.locator("[data-visitor]").innerText();
  expect((await page.request.post(`${api}/${id}/publication`, { headers, data: { action: "retire" } })).ok()).toBe(true);
  await visitor.goto(`/f/${slug}`);
  await expect(closed).toBeVisible();
  expect(await visitor.locator("[data-visitor]").innerText()).toBe(unknown);
  expect(unknown).not.toContain("Synthetic Door Church");
  await expect(closed.getByRole("button", { name: "Try again" })).toBeVisible();
  await axe();
  await shot("closed");
  await guest.close();

  async function shot(name: string) {
    const to = process.env.HARVEST_E2E_SHOTS;
    if (!to) return;
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const scheme of ["light", "dark"] as const) {
      await visitor.setViewportSize({ width, height });
      await visitor.evaluate((dark) => { document.documentElement.classList.toggle("dark", dark); document.documentElement.dataset.theme = dark ? "dark" : "light"; }, scheme === "dark");
      await visitor.waitForTimeout(250);
      await visitor.screenshot({ path: `${to}/${name}-${width}-${scheme}.png` });
    }
    await visitor.setViewportSize({ width: 390, height: 844 });
    await visitor.evaluate(() => { document.documentElement.classList.remove("dark"); document.documentElement.dataset.theme = "light"; });
  }
});
