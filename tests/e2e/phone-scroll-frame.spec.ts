import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The founder's white space (30 Dec 2026: Fundraising, Forms Build and Preview, the reading plan editor): the page's scroll area did not hold its own
// absolutely placed elements (screen-reader text, hidden inputs), so they stretched the frame around it and the whole app could slide up, leaving
// blank space at the bottom and the header cut off. Nothing outside the scroll area may scroll. Synthetic data only.
const frames = (page: Page) => page.evaluate(() => {
  const spare = (element: Element | null) => element ? element.scrollHeight - element.clientHeight : 0;
  return { page: spare(document.scrollingElement), wrapper: spare(document.querySelector('[data-slot="sidebar-wrapper"]')), inset: spare(document.querySelector('[data-slot="sidebar-inset"]')) };
});

async function still(page: Page, label: string) {
  // Streamed parts and editors have drawn.
  await page.waitForTimeout(1500);
  await expect.poll(() => frames(page), `${label}: only the scroll area scrolls`).toEqual({ page: 0, wrapper: 0, inset: 0 });
  // Bring the last field into view and focus it, the way the keyboard does, then give the screen less height and back.
  const size = page.viewportSize()!;
  await page.evaluate(() => {
    const field = [...document.querySelectorAll<HTMLElement>("#main-content :is(input, textarea, select, button)")].at(-1);
    field?.scrollIntoView({ block: "center" });
    field?.focus();
  });
  await page.setViewportSize({ width: size.width, height: 480 });
  await page.waitForTimeout(400);
  await page.setViewportSize(size);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({
    scrolled: [document.scrollingElement, document.querySelector('[data-slot="sidebar-wrapper"]'), document.querySelector('[data-slot="sidebar-inset"]')].reduce((sum, element) => sum + (element?.scrollTop ?? 0), 0),
    header: Math.round(document.querySelector("[data-shell-header]")?.getBoundingClientRect().top ?? 0),
  }));
  expect(after.scrolled, `${label}: the app did not slide`).toBe(0);
  expect(after.header, `${label}: the header is at the top`).toBeGreaterThanOrEqual(0);
}

test.use({ actionTimeout: 60_000, navigationTimeout: 180_000 });
test("the app's frame never scrolls on phone and tablet editors", async ({ page }) => {
  test.setTimeout(900_000);
  const folder = process.env.B1_SHOTS ?? "audit-shots";
  await mkdir(folder, { recursive: true });
  const headers = { origin };
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const base = `/workspaces/${tenant}`;
  const person = (await (await page.request.post(`/api/workspaces/${tenant}/contacts`, { headers, data: { name: "Anna Synthetic" } })).json()) as { id?: string; contact?: { id: string } };
  const ready = () => expect(page.locator('[data-slot="sidebar-wrapper"]')).toHaveAttribute("data-hydrated", "true", { timeout: 180_000 });

  // Make one form and one fundraiser through their own screens.
  await page.goto(`${base}/crm/forms/new`);
  await ready();
  await page.getByRole("button", { name: /^Contact/ }).click();
  await expect(page).toHaveURL(/crm\/forms\/[0-9a-f-]{36}/, { timeout: 180_000 });
  const form = new URL(page.url()).pathname;
  const made = await page.request.post(`/api/workspaces/${tenant}/fundraising`, { headers: { ...headers, "idempotency-key": randomUUID() }, data: { title: "Roof", goalCents: "100000", currency: "USD" } });
  expect(made.ok()).toBe(true);
  const body = (await made.json()) as { id?: string; fundraising?: { id: string } };
  const fundraiser = `${base}/giving/fundraising/${body.id ?? body.fundraising?.id}`;

  const screens: [string, string, (() => Promise<void>)?][] = [
    ["fundraiser", fundraiser],
    ["form-build", form],
    ["form-preview", form, async () => { await page.getByRole("button", { name: "Preview", exact: true }).or(page.getByRole("tab", { name: "Preview", exact: true })).first().click(); }],
    ["reading-plan", `${base}/reading-plans/new`],
    ["new-course", `${base}/products/new/course`],
    ["person", `${base}/crm/people/${person.id ?? person.contact?.id}`],
  ];
  for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1180 }]) {
    await page.setViewportSize(size);
    for (const [name, path, open] of screens) {
      await page.goto(path);
      await ready();
      await open?.();
      await still(page, `${name} ${size.width}`);
      await page.screenshot({ caret: "initial", path: `${folder}/frame-${name}-${size.width}.png` });
    }
  }
});
