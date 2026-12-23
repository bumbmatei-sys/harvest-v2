import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// First-run onboarding (docs/design/reference/onboarding-new): the whole way for a person and for a ministry, what goes wrong on the way, and that existing
// people never see it. Synthetic data only. Pictures at 390 and 1440, light and dark, go to audit-shots/onboarding.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
const shots = process.env.ONBOARDING_SHOTS ?? "audit-shots/onboarding";

async function shot(page: Page, name: string) {
  await page.mouse.move(0, 0);
  for (const [width, height] of [[390, 844], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      await page.waitForFunction(() => [...document.images].filter((image) => image.offsetParent).every((image) => image.complete));
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${mode} ${width}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} sideways scroll`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${mode}.png`, animations: "disabled" });
    }
  }
  // The narrowest phone: nothing runs past the edge and every control stays a full target.
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} 320 sideways scroll`).toBe(true);
  expect(await smallTouchTargets(page, { heightOnly: true }), `${name} 320 small targets`).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
}
async function visitor(browser: Browser, email: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.HARVEST_SHOTS_SCALE ?? 2) }), page = await context.newPage();
  const [a, b, c] = createHash("sha256").update(email).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  return { context, page };
}
const mails = async (email: string) => (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean)
  .map((line) => JSON.parse(line) as { to: string; text: string }).filter((mail) => mail.to === email);
async function code(email: string) {
  let found = "";
  await expect.poll(async () => { found = (await mails(email)).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? ""; return found.length; }).toBe(6);
  return found;
}
/** Email and code through the real sign-in; a wrong code is refused first. */
async function verify(page: Page, email: string, pictures?: string) {
  await expect(page.getByRole("heading", { name: "What is your email?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  if (pictures) await shot(page, `${pictures}-email`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("button", { name: /New code in \d+ s/ })).toBeDisabled();
  const input = page.getByLabel("Six-digit code"), right = await code(email);
  await input.fill(right === "000000" ? "111111" : "000000");
  await expect(page.getByText("That code is wrong or too old.")).toBeVisible();
  if (pictures) await shot(page, `${pictures}-code`);
  await input.fill(right);
  await expect(page.getByRole("heading", { name: "Tell us who you are" })).toBeVisible();
}

/** On a computer the pictured phone stays whole and inside the left side, at every screen width, 700 high. */
async function wholePhone(page: Page) {
  const size = page.viewportSize()!;
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(async () => {
      const [phone, side] = await Promise.all([page.locator(".ob-scene").boundingBox(), page.locator(".ob-picture").boundingBox()]);
      return Boolean(phone && side && phone.x >= side.x && phone.y >= side.y && phone.x + phone.width <= side.x + side.width && phone.y + phone.height <= side.y + side.height && side.y + side.height <= 700);
    }, `phone inside the left side at ${width}`).toBe(true);
  }
  await page.setViewportSize(size);
}

test("a person: welcome, the five pages, code, profile, then Home; back and reload keep what was typed", async ({ browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const email = `person-${randomUUID().slice(0, 8)}@example.test`, { context, page } = await visitor(browser, email);
  try {
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
    await shot(page, "welcome");
    await page.getByRole("button", { name: /For me/ }).click();
    for (const [index, title] of ["Make time for Scripture", "Find a church near you", "Grow together", "Keep learning", "Serve with your gifts"].entries()) {
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      await shot(page, `tour-personal-${index + 1}`);
      await page.getByRole("button", { name: index < 4 ? "Next" : "Get started", exact: true }).click();
    }
    await verify(page, email, "personal");
    await page.getByLabel("Name").fill("Ana Mendes");
    await page.getByLabel("City, optional").fill("Lisbon");
    await page.reload();
    await expect(page.getByLabel("Name")).toHaveValue("Ana Mendes");
    await expect(page.getByLabel("City, optional")).toHaveValue("Lisbon");
    await shot(page, "personal-profile");
    await page.getByRole("button", { name: "Continue" }).dblclick();
    await expect(page).toHaveURL(/\/account\/welcome/);
    // Done once: the first screen is never offered again.
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding]")).toHaveCount(0);
    // An old link to the earlier last page lands on a real one.
    await page.goto("/welcome/ready?goal=bible");
    await expect(page).toHaveURL(/\/account\/welcome/);
  } finally { await context.close(); }
});

test("a ministry: eight pages, profile, type, goal, name with logo and free address, plan, then its Home", async ({ browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const email = `ministry-${randomUUID().slice(0, 8)}@example.test`, { context, page } = await visitor(browser, email);
  const handle = `grace-${randomUUID().slice(0, 6)}`;
  try {
    await page.goto("/welcome");
    await page.getByRole("button", { name: /For my ministry/ }).click();
    for (let index = 1; index <= 8; index++) {
      await expect(page.locator("[data-onboarding='tour'] h1")).toBeVisible();
      if (index === 1) await wholePhone(page);
      await shot(page, `tour-ministry-${index}`);
      await page.getByRole("button", { name: index < 8 ? "Next" : "Get started", exact: true }).click();
    }
    await verify(page, email);
    await page.getByLabel("Name").fill("Ana Mendes");
    await shot(page, "ministry-profile");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
    for (const [name, id] of [["Church", "church"], ["Evangelist", "evangelist"], ["Missionary", "missionary"], ["Ministry or nonprofit", "ministry"], ["Christian creator", "creator"], ["Something else", "other"]]) {
      await page.getByRole("radio", { name }).click();
      await shot(page, `type-${id}`);
    }
    await page.getByRole("radio", { name: "Church" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    for (const [name, id] of [["Connect with my congregation", "connect"], ["Manage giving", "giving"], ["Build a community", "community"], ["Organize church events", "events"]]) {
      await page.getByRole("radio", { name }).click();
      await shot(page, `goal-${id}`);
    }
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Name your ministry" })).toBeVisible();
    await page.getByLabel("Name").fill("Grace Church");
    await page.getByLabel("Your address").fill("admin");
    await expect(page.getByText("This address cannot be used.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByLabel("Your address").fill(handle);
    await expect(page.getByText("This address is free")).toBeVisible();
    await page.getByLabel("Add your logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await sharp({ create: { width: 64, height: 64, channels: 3, background: "#2563eb" } }).png().toBuffer() });
    await expect(page.locator(".ob-logo img")).toBeVisible();
    await shot(page, "name");
    // Back and forward again keep what was typed.
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Name")).toHaveValue("Grace Church");
    await expect(page.getByLabel("Your address")).toHaveValue(handle);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
    await expect(page.getByText("100 people and 50 tasks")).toBeVisible();
    await shot(page, "plan");
    await page.getByRole("button", { name: /Starter/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Coming soon");
    await shot(page, "plan-starter");
    await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Start with Free" }).dblclick();
    await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
    const tenant = page.url().match(/workspaces\/([0-9a-f-]{36})/)![1];
    const bio = await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio?peek=1`)).json() as { handle: string | null };
    expect(bio.handle).toBe(handle);
    // Two taps made one ministry, and the address is now taken for the next person.
    const taken = await (await page.request.get(`/api/account/ministry-address?handle=${handle}`, { headers: { origin } })).json() as { available: boolean };
    expect(taken.available).toBe(false);
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding]")).toHaveCount(0);
  } finally { await context.close(); }
});
