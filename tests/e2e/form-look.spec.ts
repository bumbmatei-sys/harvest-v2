import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import { BRAND_THEMES } from "../../src/lib/theme-registry";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Pictures of six drawers and dialogs for the form look (founder, 23 Dec 2026), written to audit-shots/ (never committed).
const tag = process.env.FORM_LOOK_TAG ?? "after";
test.use({ deviceScaleFactor: 2 });

/** The X sits on the title's line in a full-height drawer. */
async function level(page: Page) {
  const drawer = page.getByRole("dialog").filter({ visible: true }).last();
  const close = (await drawer.getByRole("button", { name: /^(Close|Cancel|Back)$/ }).filter({ has: page.locator("svg.lucide-x") }).first().boundingBox())!;
  const title = (await drawer.getByRole("heading").first().boundingBox())!;
  expect(Math.abs(close.y + close.height / 2 - (title.y + title.height / 2)), "close button level with the title").toBeLessThanOrEqual(2);
}

/** Nothing in a drawer with a file input makes it slide sideways. */
async function still(page: Page) {
  const drawer = page.getByRole("dialog").filter({ visible: true }).last();
  expect(await drawer.evaluate((node) => node.scrollWidth - node.clientWidth), "sideways scroll").toBeLessThanOrEqual(1);
}

async function picture(page: Page, name: string, width: number) {
  for (const mode of ["light", "dark"] as const) {
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    await page.screenshot({ path: `audit-shots/${tag}-${name}-${width}-${mode}.png` });
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; document.documentElement.classList.remove("dark"); });
}

/** In every palette, light and dark: what a field draws over its drawer, and how far its words stand from that (4.5:1 for text). */
async function readable(page: Page) {
  const field = page.getByRole("dialog").filter({ visible: true }).last().getByLabel(/Email address/);
  for (const theme of BRAND_THEMES) for (const mode of ["light", "dark"] as const) {
    const [placeholder, typed] = await field.evaluate((node, [brand, value]) => {
      const root = document.documentElement;
      root.dataset.brandTheme = brand; root.dataset.theme = value; root.classList.toggle("dark", value === "dark");
      (node as HTMLElement).style.transition = "none";
      const paint = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const lum = (colors: string[]) => {
        paint.clearRect(0, 0, 1, 1);
        for (const color of colors) { paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); }
        const [r, g, b] = [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => { const c = n / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const surfaces: string[] = [];
      for (let element: Element | null = node; element; element = element.parentElement) {
        const color = getComputedStyle(element).backgroundColor;
        surfaces.unshift(color);
        if (element.getAttribute("role") === "dialog") break;
      }
      const back = lum(surfaces);
      return [getComputedStyle(node, "::placeholder").color, getComputedStyle(node).color].map((color) => { const front = lum([...surfaces, color]); return (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05); });
    }, [theme, mode] as const);
    expect(placeholder, `placeholder ${theme} ${mode}`).toBeGreaterThanOrEqual(4.5);
    expect(typed, `text ${theme} ${mode}`).toBeGreaterThanOrEqual(4.5);
  }
}

test("six drawers and dialogs", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir("audit-shots", { recursive: true });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, dialog = () => page.getByRole("dialog").filter({ visible: true }).last();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });

    await page.goto(`${root}/crm/people?create=person`);
    await expect(dialog().getByLabel("Full name")).toBeVisible();
    // The shared look: a filled field with no line, 48px on a phone; the focused one keeps its ring.
    const email = dialog().getByLabel(/Email address/);
    await expect(email).toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await expect(email).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    if (width === 390) expect((await email.boundingBox())!.height).toBeGreaterThanOrEqual(48);
    await email.focus();
    await expect(email).not.toHaveCSS("box-shadow", "none");
    await expect(email).not.toHaveCSS("border-top-color", "rgba(0, 0, 0, 0)");
    await dialog().getByLabel("Full name").focus();
    // The main button is round and the brand colour, never black (founder, 30 Dec 2026).
    const main = dialog().getByRole("button", { name: "Save person" });
    await expect(main).toHaveCSS("background-color", await page.evaluate(() => { const probe = document.body.appendChild(document.createElement("i")); probe.style.backgroundColor = "var(--action-fill)"; const colour = getComputedStyle(probe).backgroundColor; probe.remove(); return colour; }));
    await expect(main).not.toHaveCSS("background-color", await page.evaluate(() => getComputedStyle(document.body).color));
    await expect(main).toHaveCSS("border-top-left-radius", "9999px");
    await picture(page, "1-person", width);
    if (width === 390) await level(page);
    // Opting out leaves nothing of the look behind.
    const plain = await dialog().getByLabel(/Email address/).evaluate((node) => {
      const drawer = node.closest('[role="dialog"]')!, read = () => [getComputedStyle(node, "::placeholder").color, getComputedStyle(node).backgroundColor, getComputedStyle(node).borderTopLeftRadius];
      (node as HTMLElement).style.transition = "none";
      drawer.setAttribute("data-form-plain", "");
      const optedOut = read();
      drawer.removeAttribute("data-form-plain"); drawer.removeAttribute("data-form-look");
      const without = read();
      drawer.setAttribute("data-form-look", ""); (node as HTMLElement).style.transition = "";
      return { optedOut, without };
    });
    expect(plain.optedOut).toEqual(plain.without);
    // One ring per chip, 44px on a phone; in forced colours every button keeps an outline.
    const chip = dialog().locator('[data-slot="toggle-group-item"]').first();
    expect(await chip.evaluate((node) => getComputedStyle(node, "::before").display)).toBe("none");
    if (width === 390) expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.emulateMedia({ forcedColors: "active" });
    await expect(dialog().getByRole("button", { name: "Save person" })).toHaveCSS("border-top-width", "1px");
    await page.screenshot({ path: `audit-shots/${tag}-forced-${width}.png` });
    await page.emulateMedia({ forcedColors: "none" });
    if (width === 390) {
      await readable(page);
      await page.goto(`${root}/crm/people?create=person`);
      await expect(dialog().getByLabel("Full name")).toBeVisible();
    }
    await dialog().getByLabel("Full name").fill("   ");
    await dialog().getByRole("button", { name: "Save person" }).click();
    await expect(dialog().getByRole("alert")).toBeVisible();
    await dialog().getByRole("button", { name: "Save person" }).scrollIntoViewIfNeeded();
    await dialog().getByRole("alert").scrollIntoViewIfNeeded();
    await picture(page, "5-error", width);

    await page.goto(`${root}/home?settings=members`);
    await page.locator("[data-invite-open]").click();
    await expect(page.getByRole("dialog", { name: "Invite a member" })).toBeVisible();
    await picture(page, "2-invite", width);

    await page.goto(`${root}/reading-plans`);
    await page.getByRole("link", { name: "New plan" }).first().click();
    await page.locator("#plan-title").fill("Seven days of hope");
    await page.getByRole("button", { name: /add (a )?day/i }).click();
    if (width === 390) await expect(dialog()).toBeVisible();
    await picture(page, "3-plan", width);

    await page.goto(`${root}/crm/imports?entity=person`);
    await expect(dialog()).toBeVisible();
    // Choices stay radios: the arrow keys move the choice, shown as rows one under the other.
    const [people, organizations] = [dialog().getByRole("radio", { name: "People" }), dialog().getByRole("radio", { name: "Organizations" })];
    await expect(people).toBeChecked();
    expect((await organizations.locator("xpath=..").boundingBox())!.y).toBeGreaterThan((await people.locator("xpath=..").boundingBox())!.y);
    await picture(page, "4-choices", width);
    await still(page);
    if (width === 390) await level(page);
    // The check sits in the middle of its row.
    const offset = await people.evaluate((radio) => { const row = radio.parentElement!.getBoundingClientRect(), mark = radio.getBoundingClientRect(); return Math.abs(row.top + row.height / 2 - (mark.top + mark.height / 2)); });
    expect(offset).toBeLessThanOrEqual(2);
    await people.focus();
    // Held until the choice follows: the radio group checks what an arrow key focuses while the key is down.
    await page.keyboard.down("ArrowDown");
    await expect(organizations).toBeChecked();
    await page.keyboard.up("ArrowDown");

    // Only the X is drawn round: "Cancel" shares its slot name and must not grow a circle. (A phone's sheet draws its own; the file window has no "Cancel",
    // so this is read on a window that has both.)
    if (width === 1440) {
      const person = (await (await page.request.post(`/api${root}/contacts`, { headers: { origin }, data: { name: "Ana Pop" } })).json()).id as string;
      await page.goto(`${root}/crm/people/${person}`);
      await page.getByRole("button", { name: "Log activity" }).click();
      expect(await dialog().getByRole("button", { name: "Cancel" }).evaluate((node) => getComputedStyle(node, "::before").width)).not.toBe("34px");
      expect(await dialog().getByRole("button", { name: "Close" }).evaluate((node) => getComputedStyle(node, "::before").width)).toBe("34px");
    }

    await page.goto(`${root}/crm/tasks?create=task`);
    await expect(dialog().locator("#qn-task-title")).toBeVisible();
    await picture(page, "6-task", width);

    await page.goto(`${root}/files`);
    await page.getByRole("button", { name: "Upload", exact: true }).filter({ visible: true }).first().click();
    await expect(page.getByRole("dialog", { name: "Upload a file" })).toBeVisible();
    await still(page);
    await dialog().locator('input[type="file"]').focus();
    await still(page);
    await picture(page, "7-upload", width);

    if (width === 390) {
      await page.goto(`${root}/home`);
      const plus = page.locator("[data-phone-create]");
      await expect.poll(() => plus.evaluate((element) => Object.keys(element).some((key) => key.startsWith("__reactProps")))).toBe(true);
      await plus.click();
      await page.locator('[data-create-kind="community"]').click();
      await expect(dialog().locator('input[type="file"]')).toBeAttached();
      await dialog().locator('input[type="file"]').focus();
      await still(page);
    }

    // Rows of a ••• sheet stay rows: only a drawer's own buttons are round.
    if (width === 390) {
      await page.goto(`${root}/crm/people`);
      await page.locator("[data-phone-more]").filter({ visible: true }).first().click();
      await expect(dialog().getByText("Import", { exact: false }).first()).toBeVisible();
      expect(await dialog().locator("a, button:not([data-sheet-dismiss])").evaluateAll((rows) => rows.filter((row) => getComputedStyle(row).borderTopLeftRadius === "9999px").map((row) => row.textContent))).toEqual([]);
      await picture(page, "8-more", width);
    }
  }
});
