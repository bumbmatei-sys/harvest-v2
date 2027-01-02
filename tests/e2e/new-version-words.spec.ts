import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A release while a person is typing. The newer server is played by the test: our API's answers name another build, and Next's own refresh answer
// carries another build id, which is what makes Next load the whole page.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

async function release(page: Page) {
  await page.route("**/api/**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "x-harvest-build": "newer" } });
  });
  await page.route((url) => url.origin === new URL(origin).origin && !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/_next/"), async (route) => {
    if (!route.request().headers().rsc) return route.fallback();
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/"b":"[^"]*"/, '"b":"newer"') });
  });
}
const marked = (page: Page) => page.evaluate(() => (window as unknown as { __same?: boolean }).__same === true);
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { __same: boolean }).__same = true; });

test("typed words survive a release: the refresh waits and one message offers the reload", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  // A title of its own for every run: its public address must be free.
  const title = `Christmas meals ${Date.now().toString(36)}`;
  const fund = await (await page.request.post(`/api/workspaces/${tenant}/fundraising`, { headers: { origin, "idempotency-key": randomUUID() }, data: { title, goalCents: "500000", currency: "USD" } })).json() as { id: string };
  const address = `/workspaces/${tenant}/giving/fundraising/${fund.id}`;
  await page.goto(address);
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();

  // ---- Words typed on the page, then another action on it saves and asks for the page again ---------------------------------
  const field = page.getByRole("textbox", { name: "Description", exact: true });
  await field.fill("Half a sentence that must not");
  await release(page);
  await mark(page);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
  await page.waitForTimeout(5_000);
  expect(await marked(page), "the page was loaded again").toBe(true);
  await expect(field).toHaveValue("Half a sentence that must not");
  await expect(page.getByText("Harvest was updated.")).toBeVisible();

  // ---- Reload asks first while the words are there; Cancel keeps them --------------------------------------------------------
  await page.getByRole("button", { name: "Reload" }).click();
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
  // One question at a time: the message is away while it is open.
  await expect(page.getByText("Harvest was updated.")).toHaveCount(0);
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(field).toHaveValue("Half a sentence that must not");
  expect(await marked(page)).toBe(true);
  // The page is still the old one, so the message comes back.
  await expect(page.getByText("Harvest was updated.")).toBeVisible();
  // It never lies over the words being typed: here the field stands at the bottom of the window when the message arrives.
  await page.getByRole("region", { name: /Notifications/ }).locator("[data-close-button]").click();
  await expect(page.getByText("Harvest was updated.")).toHaveCount(0);
  await field.focus();
  await field.evaluate((element) => element.scrollIntoView({ block: "end" }));
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  const message = page.locator("[data-sonner-toast]").filter({ hasText: "Harvest was updated." });
  await expect(message).toBeVisible();
  await expect.poll(async () => {
    const [words, bar] = [(await field.boundingBox())!, (await message.boundingBox())!];
    return words.x + words.width <= bar.x || bar.x + bar.width <= words.x || words.y + words.height <= bar.y || bar.y + bar.height <= words.y;
  }, { message: "the message lies over the typed words" }).toBe(true);
  // The next refresh says it again, and this time the person reloads.
  await page.evaluate(() => (window as unknown as { next: { router: { refresh: () => void } } }).next.router.refresh());
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByText("Your last change is saved.")).toHaveCount(1);
  // A drawer or a tab still opens, by code or by link, without the page being asked for again.
  await page.evaluate(() => (window as unknown as { next: { router: { push: (href: string) => void } } }).next.router.push(`${location.pathname}?item=one`));
  await expect.poll(() => page.url()).toContain("?item=one");
  await page.evaluate(() => { const link = document.createElement("a"); link.href = `${location.pathname}?item=two`; link.textContent = "Second drawer"; document.querySelector("main")!.prepend(link); });
  await page.getByRole("link", { name: "Second drawer" }).click();
  await expect.poll(() => page.url()).toContain("?item=two");
  expect(await marked(page)).toBe(true);
  await expect(field).toHaveValue("Half a sentence that must not");
  // The screen's own leave question must not come on top of this one.
  page.on("dialog", (dialog) => { throw new Error(`asked twice: ${dialog.type()}`); });
  await page.evaluate(() => window.addEventListener("beforeunload", (event) => event.preventDefault()));
  await page.getByRole("button", { name: "Reload" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reload" }).click();
  await expect.poll(() => marked(page).catch(() => true)).toBe(false);
  await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();

  // ---- Nothing typed: the new version is loaded without a word --------------------------------------------------------------
  await page.waitForLoadState("networkidle");
  await mark(page);
  await page.getByRole("button", { name: "Close campaign" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirm" }).click();
  await expect.poll(() => marked(page).catch(() => true), { timeout: 30_000 }).toBe(false);
  await expect(page.getByText("Harvest was updated.")).toHaveCount(0);

  // ---- Words that were just saved are not unsaved: the saved thing is shown, by loading the new version ---------------------------
  await page.waitForLoadState("networkidle");
  await mark(page);
  await page.getByRole("textbox", { name: "Description", exact: true }).fill("A whole sentence that is saved.");
  await page.getByRole("button", { name: "Save page" }).click();
  await expect.poll(() => marked(page).catch(() => true), { timeout: 30_000 }).toBe(false);
  await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue("A whole sentence that is saved.");
  await expect(page.getByText("Harvest was updated.")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
