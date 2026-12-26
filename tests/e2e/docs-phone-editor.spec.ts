import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

const expect = baseExpect.configure({ timeout: 20000 });
// Phone Docs and blog editor (founder's layout, 4 Dec 2026): below 1024px the doc page has a top bar (back, title, pages, comments, share, menu),
// drawers for pages, sharing and the menu, a full-screen comments sheet and a formatting row above the keyboard; the desktop keeps its layout and
// gains the Share / Export menu item. Screenshots go to DOC_EDITOR_SHOTS when it is set (outside the repository).
test.use({ actionTimeout: 20000, reducedMotion: "reduce" });
const shots = process.env.DOC_EDITOR_SHOTS;
const post = (page: Page, url: string, data: unknown = {}) => page.request.post(url, { headers: { origin }, data });

async function workspace(page: Page) {
  await signIn(page);
  return (await (await post(page, "/api/workspaces", { name: "Grace Community Church", audience: "church" })).json()).tenantId as string;
}
/** axe (WCAG 2.0 to 2.2 A and AA) and no sideways scroll, then the screenshot for the founder when asked for. */
async function check(page: Page, name: string, scheme: "light" | "dark") {
  await settleForAxe(page);
  const found = (await new AxeBuilder({ page }).exclude("iframe").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
  expect(found.map((v) => `${name}/${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (shots) await page.screenshot({ path: `${shots}/${name}-${scheme}.png` });
}
/** Every visible button in `scope` has a 44px tap target. */
async function targets(page: Page, scope: string) {
  const small = await page.locator(scope).first().evaluate((root) => [...root.querySelectorAll("button:not([role=switch]), a[href], [role=tab]")].filter((n) => (n as HTMLElement).offsetParent !== null)
    .map((n) => { const r = n.getBoundingClientRect(); return { name: n.getAttribute("aria-label") ?? n.textContent?.trim() ?? "", size: Math.min(r.width, r.height) }; }).filter((b) => b.size < 44 - 0.5));
  expect(small).toEqual([]);
}

test("the phone keyboard row: a pressed button looks pressed, the link box keeps off the edges, a link without a selection, a bold list", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await workspace(page);
  const doc = await (await post(page, `/api/workspaces/${tenant}/docs`, { title: "Row checks" })).json() as { id: string };
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`);
  const keys = page.locator("[data-docs-keyboard-bar]");
  await page.locator(".ProseMirror").click();
  // A pressed button looks pressed, not only reads so.
  const bold = keys.getByRole("button", { name: "Bold", exact: true }), italic = keys.getByRole("button", { name: "Italic", exact: true });
  const fill = (button: typeof bold) => button.evaluate((node) => getComputedStyle(node).backgroundColor);
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => fill(bold)).not.toBe(await fill(italic));
  await bold.click();
  // The link field stays 16px off the screen's edges, at the narrowest phone too.
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.locator(".ProseMirror p").first().click();
    // Close keyboard is always at the right end of the row, without scrolling to it.
    const close = (await keys.getByRole("button", { name: "Close keyboard" }).boundingBox())!;
    expect(close.x + close.width, `close at ${width}`).toBeLessThanOrEqual(width);
    expect(close.x + close.width, `close at the right end at ${width}`).toBeGreaterThanOrEqual(width - 12);
    await keys.getByRole("button", { name: "Link", exact: true }).scrollIntoViewIfNeeded();
    await keys.getByRole("button", { name: "Link", exact: true }).click();
    await page.getByRole("textbox", { name: "Link address" }).fill("example.org");
    await expect(keys).toBeVisible();
    const box = (await page.locator("[data-docs-link]").boundingBox())!;
    expect(box.x, `link box at ${width}`).toBeGreaterThanOrEqual(15);
    expect(box.x + box.width, `link box at ${width}`).toBeLessThanOrEqual(width - 15);
    await page.keyboard.press("Escape");
    await expect(keys).toBeVisible();
  }
  await page.setViewportSize({ width: 390, height: 800 });
  // With nothing selected the address is the linked text; Bold chosen on an empty line survives turning it into a list.
  await page.locator(".ProseMirror p").first().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await keys.getByRole("button", { name: "Link", exact: true }).click();
  await page.getByRole("textbox", { name: "Link address" }).fill("example.org");
  await page.getByRole("textbox", { name: "Link address" }).press("Enter");
  await expect(page.locator('.ProseMirror a[href*="example.org"]')).toHaveText("example.org");
  // A refused address stays in the open box with the reason; http becomes https and a plain email address a mail link.
  const address = page.getByRole("textbox", { name: "Link address" }), box = page.locator("[data-docs-link]");
  // Once a link is added the box closes and the text takes focus again a frame later: a key pressed before that is lost,
  // the cursor stays in the link and the row shows "Remove link" where "Link" was.
  const newLine = async () => {
    await expect(box).toHaveCount(0);
    await expect(page.locator(".ProseMirror")).toBeFocused();
    await page.keyboard.press("Enter");
  };
  const add = async (typed: string) => {
    await newLine();
    await keys.getByRole("button", { name: "Link", exact: true }).click();
    await address.fill(typed);
    await address.press("Enter");
  };
  await add("javascript:alert(1)");
  await expect(box.getByRole("alert")).toHaveText("This link can't be used");
  await expect(address).toHaveValue("javascript:alert(1)");
  await address.fill("http://example.net/a");
  await expect(box.getByRole("alert")).toHaveCount(0);
  await address.press("Enter");
  await expect(page.locator('.ProseMirror a[href="https://example.net/a"]')).toHaveText("http://example.net/a");
  await add("hello@example.org");
  await expect(page.locator('.ProseMirror a[href="mailto:hello@example.org"]')).toHaveText("hello@example.org");
  await newLine();
  await bold.click();
  await keys.getByRole("button", { name: "Bulleted list", exact: true }).click();
  await page.keyboard.type("Bring bread");
  await expect(page.locator(".ProseMirror li strong")).toHaveText("Bring bread");
});

test("writing an article on a phone: the Save bar stays out of the keyboard row's way", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await workspace(page);
  const article = await (await post(page, `/api/workspaces/${tenant}/blog/posts`)).json() as { id: string };
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/workspaces/${tenant}/blog/${article.id}`);
    await page.locator("[data-blog-body] .ProseMirror").click();
    await page.keyboard.type("Seed time");
    const keys = page.locator("[data-docs-keyboard-bar]"), save = page.locator('[data-slot="sticky-save-bar"]');
    await expect(keys).toBeVisible();
    await expect(save).toHaveCount(1);
    await expect(save, `save bar at ${width}`).toBeHidden();
    await keys.getByRole("button", { name: "Close keyboard" }).click();
    await expect(save, `save bar at ${width}`).toBeVisible();
  }
});

test("phone doc editor: top bar, pages, comments, share sheet, menu, keyboard toolbar and insert drawer; desktop Share / Export", async ({ page }) => {
  test.setTimeout(600000);
  if (shots) await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const tenant = await workspace(page);
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = await (await post(page, api, { title: "Sunday service" })).json() as { id: string };
  const first = (await (await page.request.get(`${api}/${doc.id}`)).json()).pages[0].id as string;
  const intro = { type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Welcome" }] }, { type: "paragraph", content: [{ type: "text", text: "Order of service for this Sunday." }] }] };
  expect((await page.request.patch(`${api}/${doc.id}/pages/${first}`, { headers: { origin }, data: { version: 1, title: "Order of service", content: intro } })).ok()).toBe(true);
  await post(page, `${api}/${doc.id}/pages`, { title: "Announcements", parentId: first });
  await post(page, `${api}/${doc.id}/pages`, { title: "Prayer list" });

  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/docs/${doc.id}?page=${first}`);
    const bar = page.locator("[data-docs-phone-bar]");
    await expect(bar).toBeVisible();
    // Top bar: the shell's back button and title pill, then pages (with the count), comments, share and the menu. No breadcrumb, no fixed toolbar.
    await expect(page.locator("[data-phone-back]")).toBeVisible();
    await expect(page.locator("[data-phone-title]")).toContainText("Order of service");
    // The title stands right after Back and keeps at least 8px before the header buttons.
    const back = (await page.locator("[data-phone-back]").boundingBox())!, words = (await page.locator("[data-phone-title] [data-title-words]").boundingBox())!, pagesButton = (await page.locator("[data-docs-pages-button]").boundingBox())!;
    expect(words.x - (back.x + back.width), "title follows Back").toBeLessThanOrEqual(12);
    expect(pagesButton.x - (words.x + words.width), "room before the buttons").toBeGreaterThanOrEqual(8);
    await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeHidden();
    // Title first: no link row, page icon or subpages card on a phone (the pages button opens the tree); the meta line is only "Last updated".
    await expect(page.locator("[data-docs-link-row]")).toBeHidden();
    await expect(page.getByRole("button", { name: "Page icon" })).toBeHidden();
    await expect(page.locator("[data-docs-subpages]")).toBeHidden();
    await expect(page.locator("[data-docs-meta]")).toContainText("Last updated");
    await expect(page.locator("[data-docs-meta-owner]")).toBeHidden();
    const titleX = (await page.locator("[data-docs-title]").boundingBox())!.x, bodyX = (await page.locator(".ProseMirror p").first().boundingBox())!.x;
    expect(Math.abs(titleX - bodyX), "title starts on the body text's gutter").toBeLessThanOrEqual(2);
    await targets(page, "[data-docs-phone-bar]");
    await check(page, "01-doc-top-bar", scheme);

    // Pages drawer: the doc's name, search and the tree; it grows to full height.
    await bar.getByRole("button", { name: "3 pages" }).click();
    const pages = page.locator("[data-docs-pages-drawer]");
    await expect(pages.getByRole("button", { name: "Prayer list", exact: true })).toBeVisible();
    await check(page, "02-pages-drawer", scheme);
    await pages.getByRole("searchbox", { name: "Search pages" }).fill("pray");
    await expect(pages.getByRole("button", { name: "Order of service", exact: true })).toBeHidden();
    await expect(pages.getByRole("button", { name: "Prayer list", exact: true })).toBeVisible();
    await pages.getByRole("button", { name: "Expand to full height" }).click();
    await check(page, "03-pages-drawer-full", scheme);
    await page.keyboard.press("Escape");

    // Comments: full screen, three tabs, an empty state, and Add a comment at the bottom.
    await bar.getByRole("button", { name: "Comments" }).click();
    const comments = page.getByRole("dialog", { name: "Comments" });
    await expect(comments.getByRole("tab", { name: "Assigned to me" })).toBeVisible();
    if (scheme === "light") {
      await check(page, "04-comments-empty", scheme);
      await comments.getByRole("button", { name: "Add a comment" }).click();
      await comments.getByRole("textbox").fill("Can we add the youth choir?");
      await comments.getByRole("button", { name: "Send comment" }).click();
    }
    await expect(comments.locator("[data-comment-threads]")).toContainText("Can we add the youth choir?");
    await targets(page, "[data-docs-comments-sheet]");
    await check(page, "05-comments", scheme);
    await comments.getByRole("button", { name: "Back" }).click();

    // No Share button in the top bar: every share option is in the menu under Share / Export, opening its second level.
    await expect(bar.getByRole("button", { name: "Share", exact: true })).toHaveCount(0);
    await bar.getByRole("button", { name: "Doc settings" }).click();
    const menu = page.locator("[data-docs-menu]");
    await expect(menu.getByRole("tabpanel").getByRole("button").first()).toHaveText("Share / Export");
    await check(page, "09-menu", scheme);
    await menu.getByRole("tabpanel").getByRole("button", { name: "Share / Export" }).click();
    const options = menu.locator("[data-docs-submenu]");
    for (const name of ["Share with other admins", "Share on the web", "Export as Word (.docx)", "PDF", "Markdown", "HTML"]) await expect(options.getByRole(name === "PDF" || name.startsWith("Export") || name === "Markdown" || name === "HTML" ? "link" : "button", { name, exact: true })).toBeVisible();
    // Nothing that is not built is offered here.
    await expect(options.locator("[data-coming-soon]")).toHaveCount(0);
    await expect(options.getByRole("button", { name: "Share to Livestream" })).toHaveCount(0);
    await targets(page, "[data-docs-menu]");
    await check(page, "10-menu-share-export", scheme);

    // Share with other admins opens the share sheet on Permissions; Share on the web opens it on Public.
    await options.getByRole("button", { name: "Share with other admins", exact: true }).click();
    const sheet = page.locator("[data-docs-share-sheet]");
    await expect(sheet.getByRole("combobox", { name: "Who can open this doc" })).toBeVisible();
    await expect(sheet.getByText("Owner", { exact: true })).toBeVisible();
    await check(page, "07-share-permissions", scheme);
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();
    await bar.getByRole("button", { name: "Doc settings" }).click();
    await menu.getByRole("tabpanel").getByRole("button", { name: "Share / Export" }).click();
    await options.getByRole("button", { name: "Share on the web", exact: true }).click();
    await expect(sheet.getByRole("heading", { name: "Publish on the web" })).toBeVisible();
    // Public links are off on this deployment: the action stays visible, disabled, and marked Coming soon.
    await expect(sheet.getByRole("button", { name: "Publish", exact: true })).toBeDisabled();
    await expect(sheet.getByText("Coming soon")).toBeVisible();
    await check(page, "08-share-public", scheme);
    await sheet.getByRole("button", { name: "Done" }).click();
    await expect(sheet).toBeHidden();

    // Keyboard toolbar: shows while the text is edited; + opens the grouped insert drawer, and / opens the same list.
    await page.locator(".ProseMirror p").first().click();
    const keys = page.locator("[data-docs-keyboard-bar]");
    await expect(keys.getByRole("button", { name: "Undo" })).toBeVisible();
    await targets(page, "[data-docs-keyboard-bar]");
    await check(page, "11-keyboard-toolbar", scheme);
    // A doc cannot place a picture, so its row offers none.
    await expect(keys.getByRole("button", { name: "Picture", exact: true })).toHaveCount(0);
    // The whole formatting row, in one line that scrolls inside itself; the link field keeps the row open while it is typed in.
    for (const name of ["Bold", "Italic", "Link", "Bulleted list", "Numbered list", "Checklist", "Block quote"]) await expect(keys.getByRole("button", { name, exact: true })).toHaveCount(1);
    await keys.getByRole("button", { name: "Insert" }).click();
    const insert = page.getByRole("dialog", { name: "Insert" });
    for (const group of ["Attachments", "Text", "Lists", "Rich blocks", "Media"]) await expect(insert.getByText(group, { exact: true })).toBeVisible();
    await expect(insert.getByRole("option", { name: "Link a task, person or doc" })).toBeVisible();
    await check(page, "12-insert-drawer", scheme);
    await page.keyboard.press("Escape");
    if (scheme === "light") {
      await page.locator(".ProseMirror p").first().click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("/");
      await expect(page.getByRole("dialog", { name: "Insert" })).toBeVisible();
      await page.getByRole("dialog", { name: "Insert" }).getByRole("option", { name: /Checklist/ }).click();
      await expect(page.locator(".ProseMirror ul[data-type='taskList']")).toHaveCount(1);
      // Link a task, person or doc moved from above the title into + and /: it opens the existing Relationships panel.
      await page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Insert" }).click();
      await page.getByRole("dialog", { name: "Insert" }).getByRole("option", { name: "Link a task, person or doc" }).click();
      await expect(page.getByRole("button", { name: "Link a task, person or doc" })).toBeVisible();
      await check(page, "17-link-relationships", scheme);
      await page.keyboard.press("Escape");
    }
  }

  // Schedule as blog copies the open page into a blog draft and opens its schedule step.
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto(`/workspaces/${tenant}/docs/${doc.id}?page=${first}`);
  await page.locator("[data-docs-phone-bar]").getByRole("button", { name: "Doc settings" }).click();
  await page.locator("[data-docs-menu]").getByRole("tab", { name: "This page" }).click();
  await page.locator("[data-docs-menu]").getByRole("tabpanel").getByRole("button", { name: "Share / Export" }).click();
  await page.locator("[data-docs-submenu]").getByRole("button", { name: "Schedule as blog" }).click();
  // The article opens with its Publish drawer (the editor then tidies the address).
  await expect(page).toHaveURL(/\/blog\/[0-9a-f-]{36}/);
  await expect(page.locator("[data-publish-drawer]")).toBeVisible({ timeout: 180_000 });
  const postUrl = page.url().replace(/\?.*$/, "");

  // Blog article editor on a phone: back and title in the shell, the actions in one menu, the same keyboard toolbar and insert drawer.
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(postUrl);
    await expect(page.locator("#blog-title")).toHaveValue("Order of service");
    await expect(page.locator("[data-phone-back]")).toBeVisible();
    await check(page, "13-blog-editor", scheme);
    await page.locator("[data-blog-phone-menu]").click();
    await expect(page.getByRole("menuitem", { name: "Settings and SEO" })).toBeVisible();
    await check(page, "14-blog-menu", scheme);
    await page.keyboard.press("Escape");
    await page.locator("[data-blog-body] .ProseMirror").click();
    await expect(page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Picture", exact: true })).toHaveCount(1);
    await page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Insert" }).click();
    await expect(page.getByRole("dialog", { name: "Insert" }).getByRole("option", { name: /Picture/ })).toBeVisible();
    await check(page, "15-blog-insert", scheme);
    await page.keyboard.press("Escape");
  }

  // Desktop: unchanged layout; the menu's first item is Share / Export with the same options in a fly-out.
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.goto(`/workspaces/${tenant}/docs/${doc.id}?page=${first}`);
    await expect(page.locator("[data-docs-phone-bar]")).toBeHidden();
    await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
    // Desktop keeps the link row above the title, the page icon, the owner and the subpages card.
    await expect(page.locator("[data-docs-link-row]")).toBeVisible();
    await expect(page.getByRole("button", { name: "Page icon" })).toBeVisible();
    await expect(page.locator("[data-docs-meta-owner]")).toBeVisible();
    await expect(page.locator("[data-docs-subpages]")).toContainText("Announcements");
    await page.getByRole("button", { name: "Doc settings" }).click();
    await page.locator("[data-docs-menu]").getByRole("tabpanel").getByRole("button", { name: "Share / Export" }).click();
    await expect(page.locator("[data-docs-submenu]").getByRole("link", { name: "Export as Word (.docx)" })).toBeVisible();
    await check(page, "16-desktop-share-export", scheme);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
  // Share with other admins opens the existing share dialog on the desktop.
  await page.getByRole("button", { name: "Doc settings" }).click();
  await page.locator("[data-docs-menu]").getByRole("tabpanel").getByRole("button", { name: "Share / Export" }).click();
  await page.locator("[data-docs-submenu]").getByRole("button", { name: "Share with other admins" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  // The Word file downloads with the right type.
  const word = await page.request.get(`${api}/${doc.id}/export?scope=doc&format=docx`);
  expect(word.status()).toBe(200);
  expect(word.headers()["content-type"]).toContain("wordprocessingml");
});
