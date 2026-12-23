import { randomUUID } from "node:crypto";
import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// Office Browser on phones: Full screen fills the screen with the site and comes back by the button or by Back, with the same frame.
// A small neutral page on a synthetic host, answered by the test: nothing leaves the machine. It follows the colour scheme, as a real site may.
const local = "https://site.example.invalid/welcome";
const sitePage = `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Riverside</title><style>
:root{color-scheme:light dark}body{margin:0;font:16px/1.5 system-ui;background:light-dark(#fff,#14161a);color:light-dark(#1c1e21,#e8eaed)}header{padding:18px 20px;border-bottom:1px solid light-dark(#e5e7eb,#2a2d33);font-weight:700}
main{padding:20px}h1{font-size:28px;line-height:1.2;margin:0 0 12px}div{height:150px;border-radius:14px;margin:18px 0;background:light-dark(#eef2f7,#20242b)}</style>
<header>Riverside Hall</header><main><h1>Community evenings</h1><p>Every Thursday the hall opens at six. Bring a friend, or come on your own.</p><div></div><p>Tea and coffee are on the table by the door.</p><div></div></main></html>`;

test("phone browser: full screen in, out by button, out by Back, the same frame", async ({ page }) => {
  test.setTimeout(300_000);
  await page.context().route("https://site.example.invalid/**", (route) => route.fulfill({ contentType: "text/html", body: sitePage }));
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `full-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/browser`);
  const item = page.getByTestId("browser-more-fullscreen"), frame = page.getByTestId("browser-frame"), content = page.locator('[data-testid="browser-content"][data-state="active"]');
  // Nothing open: the choice is there and switched off.
  await page.getByTestId("browser-more").click();
  await expect(item).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  const field = page.getByTestId("browser-address-input");
  await field.fill(local);
  await field.press("Enter");
  await expect(frame).toHaveAttribute("data-state", "loaded");
  // A mark on the element: a remounted frame would lose it.
  await frame.evaluate((element) => { (element as HTMLElement).dataset.kept = "yes"; });
  const enter = async () => {
    await page.getByTestId("browser-more").click();
    await item.click();
    await expect(content).toHaveAttribute("data-full", "");
    await expect.poll(async () => (await frame.boundingBox())!.height).toBe(844);
    expect((await frame.boundingBox())!.width).toBe(390);
    const exit = (await page.getByTestId("browser-exit-fullscreen").boundingBox())!;
    // Bottom right, clear of both edges.
    expect([exit.x, exit.y, exit.width, exit.height]).toEqual([390 - 16 - 44, 844 - 16 - 44, 44, 44]);
  };
  const left = async () => {
    await expect(content).not.toHaveAttribute("data-full", "");
    await expect(page.getByTestId("browser-band")).toBeVisible();
    await expect(frame).toHaveAttribute("data-kept", "yes");
    await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/browser`));
    // The bottom bar is what a tap there reaches again.
    expect(await page.evaluate(() => Boolean(document.elementFromPoint(195, 815)?.closest("nav, [data-phone-dock]")))).toBe(true);
  };
  await enter();
  await page.getByTestId("browser-exit-fullscreen").click();
  await left();
  await enter();
  await page.goBack();
  await left();
  // Pictures, one load for each scheme so the app's own theme applies too.
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
    await field.fill(local);
    await field.press("Enter");
    await expect(frame).toHaveAttribute("data-state", "loaded");
    await page.getByTestId("browser-more").click();
    await page.screenshot({ path: `audit-shots/browser-full/menu-390-${scheme}.png`, animations: "disabled" });
    await item.click();
    await expect(content).toHaveAttribute("data-full", "");
    await page.screenshot({ path: `audit-shots/browser-full/full-390-${scheme}.png`, animations: "disabled" });
    await page.getByTestId("browser-exit-fullscreen").click();
  }
});

test("phone browser: links followed in full screen, one exit leaves, same page, tabs kept, no dead Back", async ({ page }) => {
  test.setTimeout(300_000);
  // A synthetic site with links; its requests are answered here, nothing leaves the machine.
  await page.context().route("https://links.example.invalid/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1) || "one";
    const next = name === "one" ? "two" : "three";
    return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="en"><title>${name}</title><body><h1>Page ${name}</h1><a href="/${next}" style="display:block;padding:40px">Next</a></body></html>` });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, `links-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  await page.goto(`/workspaces/${tenant}/crm/people`);
  await page.goto(`/workspaces/${tenant}/browser`);
  await page.getByTestId("browser-more").click();
  await page.getByRole("menuitem", { name: "New tab", exact: true }).click();
  const field = page.getByTestId("browser-address-input").filter({ visible: true });
  await field.fill("https://links.example.invalid/one");
  await field.press("Enter");
  const frame = page.getByTestId("browser-frame"), site = page.frameLocator("[data-testid=browser-frame]"), content = page.locator('[data-testid="browser-content"][data-state="active"]');
  await expect(frame).toHaveAttribute("data-state", "loaded");
  await page.getByTestId("browser-more").click();
  await page.getByTestId("browser-more-fullscreen").click();
  await expect(content).toHaveAttribute("data-full", "");
  for (const name of ["two", "three"]) {
    await site.getByRole("link", { name: "Next" }).click();
    await expect(site.getByRole("heading", { name: `Page ${name}` })).toBeVisible();
  }
  await page.getByTestId("browser-exit-fullscreen").click();
  await expect(content).not.toHaveAttribute("data-full", "");
  await expect(site.getByRole("heading", { name: "Page three" })).toBeVisible();
  await expect(page.getByTestId("browser-tab-count")).toHaveAccessibleName(/2/);
  // Back walks the site's own pages, then leaves the Browser: the step full screen left behind costs no press of its own.
  // The press itself: a step inside the site loads nothing at the top, which `goBack` would wait for.
  const back = () => page.evaluate(() => window.history.back());
  for (const name of ["two", "one"]) {
    await back();
    await expect(site.getByRole("heading", { name: `Page ${name}` })).toBeVisible();
    await expect(page.getByTestId("browser-tab-count")).toHaveAccessibleName(/2/);
  }
  await back();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/crm/people`));
});

