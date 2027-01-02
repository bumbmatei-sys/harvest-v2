import { expect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// The shared toaster on a phone (founder, 30 Dec 2026): one compact message at the bottom center, above the dock, the keyboard and the screen's bottom
// actions, never over the header. It replaces the earlier rule that moved it to the top over sheets, the app grid and dockless screens. Synthetic data only.
test("a phone toast is compact, at the bottom center, above the dock, the keyboard and the actions", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Call the new family", assigneeUserId: me } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const shot = (name: string) => page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-${name}.png` });
  const main = page.locator("main"), dock = page.locator("[data-phone-dock]"), toast = page.locator("[data-sonner-toast]").first();
  await expect(dock).toBeVisible();
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await expect.poll(async () => { const a = await toast.boundingBox(), b = await dock.boundingBox(); return a!.y + a!.height <= b!.y && a!.y > 422; }).toBe(true);
  await page.waitForTimeout(600);
  await shot("above-dock");
  // Compact and centred: a short message is only as wide as its words and buttons.
  const compact = (await toast.boundingBox())!;
  expect(compact.width).toBeLessThan(340);
  expect(Math.abs(compact.x + compact.width / 2 - 195)).toBeLessThanOrEqual(2);
  // The close X is inside the message at its end, a 44px target, with nothing hanging outside and clear of the icon and words.
  const close = (await toast.locator("[data-close-button]").boundingBox())!, icon = (await toast.locator("[data-icon]").boundingBox())!;
  const own = (await toast.boundingBox())!, words = (await toast.locator("[data-content]").boundingBox())!;
  expect(close.width).toBeGreaterThanOrEqual(44);
  expect(close.height).toBeGreaterThanOrEqual(44);
  expect(close.x).toBeGreaterThanOrEqual(Math.max(icon.x + icon.width, words.x + words.width) - 1);
  expect(close.x + close.width).toBeLessThanOrEqual(own.x + own.width + 0.5);
  expect(close.y).toBeGreaterThanOrEqual(own.y - 0.5);
  expect(close.y + close.height).toBeLessThanOrEqual(own.y + own.height + 0.5);
  // With the keyboard up the message stays at the bottom of what is left of the screen.
  const bottomOf = () => expect.poll(async () => { const box = await toast.boundingBox(); return box ? box.y + box.height : 0; });
  await page.evaluate(() => { Object.defineProperty(window.visualViewport!, "height", { configurable: true, get: () => 500 }); window.visualViewport!.dispatchEvent(new Event("resize")); });
  await bottomOf().toBeLessThanOrEqual(500);
  await bottomOf().toBeGreaterThan(420);
  await page.evaluate(() => { delete (window.visualViewport as unknown as { height?: number }).height; window.visualViewport!.dispatchEvent(new Event("resize")); });
  await bottomOf().toBeGreaterThan(500);
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(main.getByRole("checkbox").first()).not.toBeChecked();
  // With a sheet open the message goes to the top: it covers none of the sheet's controls (review of #1247).
  await page.route("**/undo-completion", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "The next task in this series has changed, so this was not undone." }) }));
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.getByRole("button", { name: "Undo" }).first().click();
  const refusal = page.locator("[data-sonner-toast]").filter({ hasText: "has changed" });
  await expect(refusal).toBeVisible();
  await page.getByRole("navigation", { name: "Show tasks" }).waitFor();
  await page.locator("main [data-phone-more]").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  const overlaps = (message: typeof refusal) => message.evaluate((element) => {
    const own = element.getBoundingClientRect(), panel = [...document.querySelectorAll('[role="dialog"][data-state="open"]')].at(-1)!;
    const covered = [...panel.querySelectorAll("h1, h2, button, a[href], input, textarea, select")].filter((control) => {
      const box = control.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.top < window.innerHeight && box.left < own.right && box.right > own.left && box.top < own.bottom && box.bottom > own.top;
    });
    return { covered: covered.map((control) => control.textContent?.trim() ?? control.tagName), bottomHalf: own.top > window.innerHeight / 2, inside: own.left >= 0 && own.right <= window.innerWidth && own.bottom <= window.innerHeight };
  });
  await expect.poll(() => overlaps(refusal)).toEqual({ covered: [], bottomHalf: false, inside: true });
  await page.waitForTimeout(600);
  await shot("sheet-open");
  // A tall panel: the message lies over none of its title, close button or fields.
  expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: "Visit the hospital", assigneeUserId: me } })).ok()).toBe(true);
  await page.reload();
  await main.getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.locator("main [data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: /^(New|Add) task$/ }).click();
  // A short screen, so the form reaches the top as the tall panels do.
  await page.setViewportSize({ width: 390, height: 520 });
  const panel = page.getByRole("dialog").last(), message = page.locator("[data-sonner-toast]").filter({ hasText: "Task completed" }).first();
  const title = panel.getByRole("heading", { name: /^(New|Add) task$/ });
  await expect(title).toBeVisible();
  await expect.poll(async () => (await title.boundingBox())!.y, "the panel reaches the top").toBeLessThan(140);
  await expect.poll(async () => (await overlaps(message)).covered).toEqual([]);
  await page.waitForTimeout(600);
  await shot("tall-panel");
});

test("a phone editor without a dock keeps its save bar uncovered", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const created = await (await page.request.post(`/api/workspaces/${tenant}/blog/posts`, { headers: { origin }, data: {} })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/blog/${created.id}`);
  const title = page.getByRole("textbox", { name: "Title" }).first(), save = page.getByRole("button", { name: "Save", exact: true });
  await title.fill("Sunday notes");
  await save.click();
  const toast = page.locator("[data-sonner-toast]").first();
  await expect(toast).toBeVisible();
  await title.fill("Sunday notes, again");
  await expect(save).toBeVisible();
  const back = page.locator('[data-phone-back], [data-testid="phone-detail-back"]').first();
  // Above the screen's own Save bar, never over it or the header's back button.
  await expect.poll(async () => {
    const a = await toast.boundingBox(), b = await save.boundingBox(), c = await back.boundingBox();
    return !!a && !!b && !!c && a.y + a.height <= b.y && a.y > 422 && a.y >= c.y + c.height;
  }).toBe(true);
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-editor.png` });
});

test("a phone toast stays still while the page scrolls, keeps off the field being typed in, and clears a tablet's keyboard", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  for (let at = 1; at <= 24; at++) expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title: `Call family ${at}`, assigneeUserId: me } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const toast = page.locator("[data-sonner-toast]").first();
  await page.locator("main").getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.waitForTimeout(700);
  // Forty steps of scrolling: the message (and its Undo) never moves from under the finger.
  const places = new Set<number>();
  for (let step = 0; step < 40; step++) {
    await page.evaluate(() => { document.querySelector("#main-content")!.scrollTop += 17; });
    await page.waitForTimeout(30);
    places.add(Math.round((await toast.boundingBox())!.y));
  }
  expect([...places]).toHaveLength(1);
  // A field in the lower half, where the message would stand, is being typed in: the message keeps clear of it.
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement("textarea"));
    field.setAttribute("data-typed", "");
    field.style.cssText = "position:absolute;left:20px;right:20px;top:660px;height:80px;z-index:10";
    field.focus();
  });
  const field = page.locator("[data-typed]");
  await expect.poll(async () => { const a = (await toast.boundingBox())!, b = (await field.boundingBox())!; return a.y + a.height <= b.y || a.y >= b.y + b.height; }).toBe(true);
  await field.evaluate((element) => element.remove());
  // A tablet with its keyboard up: the message stands above the keyboard too.
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.reload();
  await page.locator("main").getByRole("checkbox").first().click();
  await expect(toast).toContainText("Task completed");
  await page.evaluate(() => { Object.defineProperty(window.visualViewport!, "height", { configurable: true, get: () => 700 }); window.visualViewport!.dispatchEvent(new Event("resize")); });
  await expect.poll(async () => { const box = (await toast.boundingBox())!; return box.y + box.height; }).toBeLessThanOrEqual(700);
});

test("a failure's Try again leaves with its page, and one message shows at a time", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  for (const title of ["Call the new family", "Visit the hospital"]) expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title, assigneeUserId: me } })).ok()).toBe(true);
  // Two messages at once: only the newest is drawn, never an empty card of the older one behind it.
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const boxes = page.locator("main").getByRole("checkbox");
  await boxes.first().click();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
  await boxes.first().click();
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(2);
  await expect(page.locator('[data-sonner-toast][data-visible="true"]')).toHaveCount(1);
  // A failure that offers Try again stays, and goes when its page is left.
  await page.goto(`/workspaces/${tenant}/home`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible();
  await page.route("**/home-layout/favorites", (route) => route.request().method() === "PUT" ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.fallback());
  const dock = page.locator("[data-app-dock]").first();
  await dock.getByRole("button", { name: "Open applications" }).click();
  await page.locator("[data-app-edit]").click();
  await page.locator("[data-app-favorites]").click();
  await page.locator("[data-app-favorites-sheet]").getByRole("checkbox", { name: "Docs" }).click();
  const failed = page.locator("[data-sonner-toast]").filter({ hasText: "Your pinned apps were not saved." });
  await expect(failed).toBeVisible();
  await page.keyboard.press("Escape");
  await dock.getByRole("link", { name: "People" }).click();
  await expect(page).toHaveURL(/crm\/people/);
  await expect(failed).toHaveCount(0);
});

test("a failure without a button is read for its whole time before a success takes its place", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  for (const title of ["Call the new family", "Visit the hospital"]) expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title, assigneeUserId: me } })).ok()).toBe(true);
  await page.route("**/undo-completion", (route) => route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "The next task in this series has changed, so this was not undone." }) }));
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  const boxes = page.locator("main").getByRole("checkbox"), visible = page.locator('[data-sonner-toast][data-visible="true"]');
  await boxes.first().click();
  await page.getByRole("button", { name: "Undo" }).click();
  const refusal = visible.filter({ hasText: "has changed" });
  await expect(refusal).toBeVisible();
  await boxes.first().click();
  await page.waitForTimeout(2500);
  await expect(refusal).toBeVisible();
  await expect(visible.filter({ hasText: "Task completed" })).toHaveCount(0);
  await expect(visible.filter({ hasText: "Task completed" })).toBeVisible({ timeout: 10_000 });
  await expect(refusal).toHaveCount(0);
});

test("a failure's Try again goes when the same thing works later", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `toast-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  const current = (await (await page.request.get(api)).json()) as { version: number };
  expect((await page.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const general = ((await (await page.request.get(`${api}/categories`)).json()) as { id: string }[])[0]!.id;
  const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello everyone" }] }] };
  expect((await page.request.post(`/api/communities/${slug}/posts`, { headers: { origin }, data: { categoryId: general, title: "Welcome", body: doc, videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);

  await page.goto(`/communities/${slug}/forum`);
  await expect(page.locator("[data-phone-post]").first()).toBeVisible();
  // The community frame has no hydration mark: the button is pressed once React listens to it.
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-phone-post] button[aria-pressed]") ?? {}).some((key) => key.startsWith("__reactProps")), undefined, { timeout: 120_000 });
  let fail = true;
  await page.route("**/likes", (route) => { if (!fail) return route.fallback(); fail = false; return route.fulfill({ status: 500, contentType: "application/json", body: "{}" }); });
  const heart = page.locator("[data-phone-post] button[aria-pressed]").first(), failed = page.locator("[data-sonner-toast]").filter({ hasText: "Try again" });
  await heart.click();
  await expect(failed).toBeVisible();
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  await expect(failed).toHaveCount(0);
});

// A message never lies over a button that can be pressed, whichever came first, the drawer or the message (review of #1247).
test("a phone message covers no button of an open drawer, in both orders", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const me = (await (await page.request.get("/api/auth/get-session")).json()).user.id as string;
  for (const title of ["Call the new family", "Visit the hospital", "Write to Ruth"]) expect((await page.request.post(`/api/workspaces/${tenant}/crm/tasks`, { headers: { origin }, data: { title, assigneeUserId: me } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/crm/tasks`);
  await expect(page.locator("[data-hydrated=true]")).toBeVisible({ timeout: 180_000 });
  const boxes = page.locator('main [role="checkbox"]'), toast = page.locator('[data-sonner-toast][data-visible="true"]'), drawer = page.getByRole("dialog");
  await expect(boxes.first()).toBeVisible();
  /** The names of the drawer's controls that the message lies over. */
  const covered = () => page.evaluate(() => {
    const message = document.querySelector('[data-sonner-toast][data-visible="true"]')!.getBoundingClientRect(), panel = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
    return [...panel.querySelectorAll<HTMLElement>("a[href], button, input, textarea, select")].filter((control) => {
      const box = control.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && box.top < innerHeight && box.bottom > 0 && box.left < message.right && box.right > message.left && box.top < message.bottom && box.bottom > message.top;
    }).map((control) => control.getAttribute("aria-label") || control.textContent?.trim() || control.outerHTML.slice(0, 60));
  });
  const openDrawer = async () => { await page.locator("[data-list-add]").first().evaluate((add) => (add as HTMLElement).click()); await expect(drawer.getByLabel("Title", { exact: true })).toBeVisible(); };
  // The message first, then the drawer.
  await boxes.first().click();
  await expect(toast).toContainText("Task completed");
  await openDrawer();
  await expect.poll(covered, { message: "message, then drawer" }).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-message-then-drawer-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);
  // Without a drawer it is back at the bottom center.
  await expect(page.locator("[data-sonner-toaster]")).toHaveAttribute("data-y-position", "bottom");
  // The drawer first, then the message (as when something inside it reports).
  await openDrawer();
  await boxes.nth(1).evaluate((box) => (box as HTMLElement).click());
  await expect(toast).toContainText("Task completed");
  await expect.poll(covered, { message: "drawer, then message" }).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-drawer-then-message-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
});

// An open ••• menu is covered no more than a drawer (review of #1247).
test("a phone message covers no entry of an open menu, in both orders", async ({ page }) => {
  test.setTimeout(400_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `menu-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Youth Group", slug } })).json()) as { id: string };
  const api = `/api/workspaces/${tenant}/communities/${community.id}`;
  const current = (await (await page.request.get(api)).json()) as { version: number };
  expect((await page.request.post(`${api}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);
  const general = ((await (await page.request.get(`${api}/categories`)).json()) as { id: string }[])[0]!.id;
  const doc = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello everyone" }] }] };
  for (const title of ["Welcome", "Supper on Friday"]) expect((await page.request.post(`/api/communities/${slug}/posts`, { headers: { origin }, data: { categoryId: general, title, body: doc, videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);
  await page.goto(`/communities/${slug}/forum`);
  await expect(page.locator("[data-phone-post]")).toHaveCount(2, { timeout: 180_000 });
  await page.waitForFunction(() => Object.keys(document.querySelector("[data-phone-post] button[aria-pressed]") ?? {}).some((key) => key.startsWith("__reactProps")), undefined, { timeout: 120_000 });
  // Every like fails, so its message, which offers Try again, stays.
  await page.route("**/likes", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  const heart = page.locator("[data-phone-post] button[aria-pressed]").first(), toast = page.locator('[data-sonner-toast][data-visible="true"]');
  const menuButton = page.locator('[data-phone-post] [aria-haspopup="menu"]').last(), menu = page.getByRole("menu");
  const covered = () => page.evaluate(() => {
    const message = document.querySelector('[data-sonner-toast][data-visible="true"]')!.getBoundingClientRect(), open = document.querySelector('[role="menu"]')!;
    return [...open.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((item) => {
      const box = item.getBoundingClientRect();
      return box.left < message.right && box.right > message.left && box.top < message.bottom && box.bottom > message.top;
    }).map((item) => item.textContent?.trim());
  });
  // The message first, then the menu.
  await heart.click();
  await expect(toast).toContainText("Try again");
  await menuButton.evaluate((button) => button.scrollIntoView({ block: "end" }));
  await menuButton.click();
  await expect(menu).toBeVisible();
  await expect.poll(covered, { message: "message, then menu" }).toEqual([]);
  await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-message-then-menu.png` });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await toast.locator("[data-close-button]").click();
  await expect(toast).toHaveCount(0);
  // The menu first, then the message.
  await menuButton.click();
  await expect(menu).toBeVisible();
  await heart.evaluate((button) => (button as HTMLElement).click());
  await expect(toast).toContainText("Try again");
  await expect(menu).toBeVisible();
  await expect.poll(covered, { message: "menu, then message" }).toEqual([]);
  await page.screenshot({ path: `${process.env.R4_SHOTS ?? "audit-shots"}/toast-menu-then-message.png` });
});
