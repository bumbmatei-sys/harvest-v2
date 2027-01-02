import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as check, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Ways to give as in the founder drawings of 24 Dec 2026: the list, adding by a pasted link or a logo, the Give block in the page editor, and what a
// visitor sees (list, tiles, details to copy), on a phone and a computer, light and dark. Synthetic data only; nothing is paid, sent or fetched.
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
const expect = check.configure({ timeout: 30_000 });
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/ways-to-give";

async function look(page: Page, name: string, widths: [number, number][] = [[390, 844]]) {
  for (const [width, height] of widths) {
    await page.setViewportSize({ width, height });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations;
      expect.soft(found.map((v) => `${name} ${width} ${scheme} ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} sideways scroll`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

test("a ministry adds ways to give and a visitor uses them", async ({ page, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  await signIn(page);
  const headers = { origin };
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Harbour Light Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`, list = `/workspaces/${tenant}/giving/ways-to-give`, rows = page.locator("[data-giving-row]");

  // Empty: three brand tiles and one button; back and "+" in the header.
  await page.goto(list);
  await expect(page.getByRole("heading", { name: "Let people give" })).toBeVisible();
  await expect(page.locator("[data-shell-header] [data-list-add]")).toBeVisible();
  await look(page, "list-empty");

  expect((await page.locator("[data-giving-empty] [data-giving-add-button]").boundingBox())!.height).toBeGreaterThanOrEqual(52);

  // A wrong link in a username field says why, and typed details are asked about before they are dropped.
  await page.locator("[data-giving-empty] [data-giving-add-button]").click();
  await page.locator('[data-giving-choice="venmo"]').click();
  await page.locator("[data-giving-form]").getByLabel("Your link or username").fill("https://example.org/me");
  await page.locator("[data-giving-form]").getByRole("button", { name: "Save" }).click();
  await expect(page.locator("[data-giving-form] [data-slot=field-error]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(page.locator("[data-giving-form]")).toHaveCount(0);

  // A pasted link is recognized by its address; an unknown one says which services work.
  await page.locator("[data-giving-empty] [data-giving-add-button]").click();
  await expect(page.locator("[data-giving-choice]")).toHaveCount(12);
  await look(page, "add");
  const paste = page.getByRole("textbox", { name: "Paste your link" });
  await paste.fill("https://example.org/give");
  await paste.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "These work: PayPal, Wise" })).toBeVisible();
  await paste.fill("wise.com/pay/business/synthetic");
  await paste.press("Enter");
  const form = page.locator("[data-giving-form]");
  await expect(form.locator("[data-giving-recognized]")).toHaveText("This is a Wise link");
  await expect(form.getByLabel("Button text")).toHaveValue("Give with Wise");
  await form.getByLabel("Line below (optional)").fill("Card or bank");
  await look(page, "add-link");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(rows).toHaveCount(1);

  // Zelle takes the name on the account; a bank transfer its details and a reference.
  await page.locator("[data-shell-header] [data-list-add]").click();
  await page.locator('[data-giving-choice="zelle"]').click();
  await form.getByLabel("Email or US phone").fill("give@example.invalid");
  await form.getByLabel("Name on the account").fill("Harbour Light Church");
  await look(page, "add-zelle");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(rows).toHaveCount(2);
  await page.locator("[data-shell-header] [data-list-add]").click();
  await page.locator('[data-giving-choice="bank_transfer"]').click();
  await form.getByLabel("Account holder").fill("Harbour Light Church");
  await form.getByLabel("IBAN").fill("DE89 3704 0044 0532 0130 00");
  await form.getByLabel("BIC (optional)").fill("COBADEFFXXX");
  await form.getByLabel("Reference (optional)").fill("Offering");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText("DE89 •••• 3000");
  await look(page, "list", [[390, 844], [1440, 900]]);

  // A row's switch, and a row opens to change it.
  const wise = rows.first();
  await wise.getByRole("switch").click();
  await expect(wise.getByRole("switch")).not.toBeChecked();
  await expect(wise.getByRole("switch")).toBeEnabled();
  await wise.getByRole("switch").click();
  await expect(wise.getByRole("switch")).toBeChecked();
  await wise.locator("[data-giving-edit]").click();
  await expect(form.getByLabel("Your link")).toHaveValue("https://wise.com/pay/business/synthetic");
  await page.keyboard.press("Escape");

  // The page editor: the Give block's look and switches, and adding a way without leaving. A page needs a picture before it can be published.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.locator('[data-image-slot="circle"] input[type="file"]').setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from((await page.evaluate(() => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 600 }), c = canvas.getContext("2d")!;
    c.fillStyle = "#1d455a"; c.fillRect(0, 0, 600, 600); c.fillStyle = "#ffffff"; c.font = "600 240px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("HL", 300, 316);
    return canvas.toDataURL("image/png");
  })).split(",")[1], "base64") });
  await page.getByRole("button", { name: "Use picture" }).click();
  await expect(page.locator('[data-image-slot="circle"]')).toHaveAttribute("data-filled", "true", { timeout: 90_000 });
  const owned = await (await page.request.get(`${api}/link-in-bio`)).json();
  const handle = `give-${Date.now().toString(36)}`;
  const definition = { ...owned.draft, name: "Harbour Light Church", blocks: [{ type: "giving", id: "block001", hidden: false, tab: "home", title: "Give" }] };
  const put = await page.request.put(`${api}/link-in-bio`, { headers, data: { version: owned.version, handle, definition } });
  expect(put.status(), await put.text()).toBeLessThan(300);
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByRole("button", { name: "Give", exact: true }).click();
  const fields = page.locator("[data-give-block-fields]");
  await expect(fields.locator("[data-give-switch]")).toHaveCount(3);
  await fields.locator("[data-give-add]").click();
  await page.locator('[data-giving-choice="revolut"]').click();
  await form.getByLabel("Your link or username").fill("@syntheticchurch");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(fields.locator("[data-give-switch]")).toHaveCount(4);
  await look(page, "block");
  // With four ways, Done is reached whole, with room under it.
  const done = page.getByRole("button", { name: "Done", exact: true });
  await done.scrollIntoViewIfNeeded();
  await page.locator("[data-builder-drawer]").evaluate((node) => { node.scrollTop = node.scrollHeight; });
  const at = (await done.boundingBox())!;
  expect(at.y + at.height).toBeLessThanOrEqual(844 - 12);
  await look(page, "block-end");

  // Publish with a list, then look as a visitor.
  const publish = async () => {
    const now = await (await page.request.get(`${api}/link-in-bio`)).json();
    const sent = await page.request.post(`${api}/link-in-bio/publication`, { headers, data: { version: now.version, action: "publish" } });
    expect(sent.status(), await sent.text()).toBeLessThan(300);
  };
  await publish();
  // Beside the list on a computer: the page's own picture and its two main buttons, as visitors see them.
  await page.goto(list);
  const beside = page.locator("[data-giving-preview]");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(beside.locator("[data-bio-photo]")).toBeVisible();
  await expect(beside.getByRole("button", { name: "Give", exact: true })).toBeVisible();
  // No Follow button is put on the page by itself.
  await expect(beside.getByRole("button", { name: "Follow", exact: true })).toHaveCount(0);
  await page.screenshot({ path: `${shots}/list-published-1440.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  const visitor = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  const pub = await visitor.newPage(), card = pub.locator("[data-ways-to-give]");
  await pub.goto(`/@${handle}`);
  await expect(card.locator("[data-giving-notice]")).toHaveText("Gifts go straight to Harbour Light Church.");
  await expect(card.locator("[data-giving-method]")).toHaveCount(4);
  await expect(card.getByRole("link", { name: /Give with Wise/ })).toHaveAttribute("target", "_blank");
  await expect(card.getByRole("link", { name: /Give with Revolut/ })).toHaveAttribute("href", "https://revolut.me/syntheticchurch");
  await expect(card).toContainText("Account details to copy");
  await card.scrollIntoViewIfNeeded();
  await look(pub, "page", [[390, 844], [1440, 900]]);

  // Zelle and bank transfer show what to copy.
  await card.locator('[data-giving-method="zelle"] button').click();
  const details = pub.locator("[data-giving-details]");
  await expect(details).toContainText("give@example.invalid");
  await expect(details).toContainText("Harbour Light Church");
  await look(pub, "zelle");
  await pub.keyboard.press("Escape");
  await card.locator('[data-giving-method="bank_transfer"] button').click();
  await expect(details).toContainText("DE89 3704 0044 0532 0130 00");
  await expect(details).toContainText("Offering");
  await look(pub, "bank");
  await pub.keyboard.press("Escape");
  // On a computer the details open in a window.
  await pub.setViewportSize({ width: 1440, height: 900 });
  await card.locator('[data-giving-method="bank_transfer"] button').click();
  await expect(pub.getByRole("dialog")).toContainText("DE89 3704 0044 0532 0130 00");
  for (const scheme of ["light", "dark"] as const) {
    await pub.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    await pub.screenshot({ path: `${shots}/bank-window-1440-${scheme}.png` });
  }
  await pub.keyboard.press("Escape");
  await pub.setViewportSize({ width: 390, height: 844 });

  // The amount step is gone: an old address with an amount opens the ways directly.
  await pub.goto(`/@${handle}/give?amount=40`);
  await expect(pub.locator("[data-giving-method]")).toHaveCount(4);
  await look(pub, "give");

  // The Give button under the name is the owner's choice; the Give block stays either way.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByRole("button", { name: "Design" }).click();
  const giveButton = page.getByRole("switch", { name: "Give button" });
  await expect(giveButton).toBeChecked();
  await giveButton.click();
  await expect.poll(async () => (await (await page.request.get(`${api}/link-in-bio`)).json()).draft.giveButton, { timeout: 60_000 }).toBe(false);
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(pub.locator("[data-ways-to-give]")).toBeVisible();
  await expect(pub.getByRole("link", { name: "Give", exact: true })).toHaveCount(0);

  // Tiles, with one way switched off on the page.
  await page.goto(`/workspaces/${tenant}/link-in-bio`);
  await page.getByRole("button", { name: "Give", exact: true }).click();
  await fields.locator('[data-give-look="tiles"]').click();
  await fields.locator('[data-give-switch="revolut"]').getByRole("switch").click();
  await expect.poll(async () => JSON.stringify((await (await page.request.get(`${api}/link-in-bio`)).json()).draft.blocks[0].off?.length ?? 0), { timeout: 60_000 }).toBe("1");
  await publish();
  await pub.goto(`/@${handle}`);
  await expect(card.locator("[data-giving-method]")).toHaveCount(3);
  await card.scrollIntoViewIfNeeded();
  await look(pub, "tiles");
  await visitor.close();
});
