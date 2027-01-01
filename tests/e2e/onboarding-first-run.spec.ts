import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import sharp from "sharp";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { planCatalog, type MeterId, type PlanId } from "../../src/lib/plan-catalog";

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
/** A low narrow phone: the picture starts under the step dots, so the dots stay easy to see. */
async function lowPhone(page: Page, name: string) {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.screenshot({ path: `${shots}/${name}-360x640.png`, animations: "disabled" });
  const [dots, picture] = await Promise.all([page.locator(".ob-dots").boundingBox(), page.locator(".ob-scene").boundingBox()]);
  expect(Boolean(dots && picture && picture.y + picture.height * 64 / 368 >= dots.y + dots.height), `${name}: drawing under the dots`).toBe(true);
  const sheet = await page.locator(".ob-copy").boundingBox();
  expect(Boolean(picture && sheet && picture.y + picture.height <= sheet.y + 1), `${name}: picture above the sheet`).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
}
/** The plan page against its drawing: a phone opens one plan at a time, a computer shows four whole cards of one height. */
async function planPage(page: Page) {
  const rows = page.locator(".ob-plan-list > li"), open = page.locator(".ob-plan-list > li[data-open]");
  await expect(open).toHaveAttribute("data-plan", "free");
  // Every figure comes from the catalog, also here.
  const limit = (plan: PlanId, meter: MeterId) => Number(planCatalog[plan].limits[meter]).toLocaleString("en");
  await expect(open).toContainText(`${limit("free", "contacts")} people, ${limit("free", "tasks")} tasks`);
  // Yearly is the start: each paid plan shows its share a month and the year's total; monthly is a switch away. Free stays chosen and Pro is only marked.
  const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en")}`;
  const interval = page.locator("[data-interval-switch]").filter({ visible: true });
  await expect(interval.getByRole("radio", { name: /^Yearly/ })).toHaveAttribute("aria-checked", "true");
  for (const plan of ["starter", "pro", "organization"] as const) {
    const row = page.locator(`.ob-plan-list > li[data-plan="${plan}"] > button`);
    await expect(row).toContainText(dollars(planCatalog[plan].price.yearlyCents / 12));
    await expect(row).toContainText(`${dollars(planCatalog[plan].price.yearlyCents)} a year`);
  }
  await expect(page.locator(".ob-plan-list > li[data-best]")).toHaveAttribute("data-plan", "pro");
  await interval.getByRole("radio", { name: "Monthly" }).click();
  await expect(page.locator('.ob-plan-list > li[data-plan="pro"] > button')).toContainText(dollars(planCatalog.pro.price.monthlyCents));
  await interval.getByRole("radio", { name: /^Yearly/ }).click();
  await shot(page, "plan");
  for (const [plan, line] of [["starter", `${limit("starter", "activeEvents")} events and forms, ${limit("starter", "courses")} courses and products`], ["pro", `${limit("pro", "seats")} admins, each with their own role`],
    ["organization", `${limit("organization", "seats")} admins, several church locations`], ["free", `${limit("free", "tasks")} tasks`]] as const) {
    const name = planCatalog[plan].label;
    const row = page.getByRole("button", { name: new RegExp(`^${name} `) });
    await row.click();
    await expect(row).toHaveAttribute("aria-expanded", "true");
    await expect(row).toBeFocused();
    await expect(open).toHaveAttribute("data-plan", plan);
    await expect(open).toContainText(line);
    await expect(page.locator(".ob-plan-list button[aria-expanded='true']")).toHaveCount(1);
    await expect.poll(() => rows.evaluateAll((items) => items.map((item) => item.getAttribute("data-plan")).join())).toBe("free,starter,pro,organization");
    // The opened card's top is in view, above the docked button.
    await expect.poll(async () => {
      const [card, button] = await Promise.all([open.boundingBox(), page.getByRole("button", { name: "Start with Free" }).boundingBox()]);
      return Boolean(card && button && card.y >= -1 && card.y + Math.min(card.height, 200) <= button.y);
    }, `${plan} in view`).toBe(true);
    await shot(page, `plan-open-${plan}`);
  }
  await page.setViewportSize({ width: 360, height: 640 });
  await page.screenshot({ path: `${shots}/plan-360x640.png` });
  // At the end of the page the last line is clear of the docked button.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const [later, button] = await Promise.all([page.locator(".ob-later").boundingBox(), page.getByRole("button", { name: "Start with Free" }).boundingBox()]);
  expect(Boolean(later && button && later.y + later.height <= button.y), "the last line is above the button").toBe(true);
  // A low computer window: the button is seen without scrolling.
  await page.setViewportSize({ width: 1440, height: 700 });
  await page.evaluate(() => window.scrollTo(0, 0));
  const low = await page.getByRole("button", { name: "Start with Free" }).boundingBox();
  expect(Boolean(low && low.y + low.height <= 700), "the button is in the low window").toBe(true);
  await page.screenshot({ path: `${shots}/plan-1440x700.png` });
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: `${shots}/plan-grid-${width}.png`, fullPage: true });
    const boxes = await page.locator(".ob-plan-grid > li").evaluateAll((cards) => cards.map((card) => {
      const box = card.getBoundingClientRect();
      return { height: Math.round(box.height), whole: box.left >= 0 && box.right <= innerWidth && [...card.querySelectorAll("*")].every((part) => part.getBoundingClientRect().right <= box.right + 0.5) };
    }));
    expect(boxes.length).toBe(4);
    expect(boxes.every((box) => box.whole), `plan cards whole at ${width}`).toBe(true);
    expect(new Set(boxes.map((box) => box.height)).size, `plan cards one height at ${width}`).toBe(1);
  }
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
  await expect(page.getByRole("heading", { name: "Welcome to Harvest" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  if (pictures) await shot(page, `${pictures}-email`);
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("button", { name: /New code in \d+ s/ })).toBeDisabled();
  const input = page.getByLabel("Six-digit code"), right = await code(email);
  await input.fill(right === "000000" ? "111111" : "000000");
  await expect(page.getByText("That code is wrong or too old.")).toBeVisible();
  // The cursor is back in the field, the wrong code selected, so typing replaces it.
  await expect(input).toBeFocused();
  expect(await input.evaluate((field: HTMLInputElement) => (field.selectionEnd ?? 0) - (field.selectionStart ?? 0))).toBe(6);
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
    // A low computer window: the whole Welcome without scrolling.
    await page.setViewportSize({ width: 1440, height: 700 });
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding='welcome']")).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(700);
    // Lower still, the pictures get smaller in their own shape: never cut, never stretched.
    for (const [width, height] of [[1440, 600], [1024, 640]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => [...document.images].filter((image) => image.offsetParent).every((image) => image.complete && image.naturalWidth > 0));
      expect(await page.locator(".ob-welcome img").evaluateAll((images) => (images as HTMLImageElement[]).filter((image) => image.offsetParent)
        .every((image) => Math.abs(image.clientWidth / image.clientHeight - image.naturalWidth / image.naturalHeight) < 0.02)), `welcome pictures ${width}x${height}`).toBe(true);
      await page.screenshot({ path: `${shots}/welcome-${width}x${height}.png`, fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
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
    await page.goto("/welcome", { waitUntil: "commit" });
    await expect(page).toHaveURL(/\/account\/welcome/);
    await expect(page.locator("[data-onboarding]")).toHaveCount(0);
    // The first day: the next step with its picture and First steps; hidden with •••, brought back in Settings.
    await page.goto("/account/welcome");
    const card = page.locator("[data-first-steps]").filter({ visible: true });
    await expect(card.locator("[data-next-step]")).toContainText("Choose a reading plan");
    await expect(card).toContainText("Create your profile");
    await expect(card.locator('[data-first-step="community"]')).toBeVisible();
    // The church step stands in for the separate "Find a church" row until the card is gone.
    const churchRow = page.getByRole("link", { name: "Find a church", exact: true }).filter({ visible: true });
    await expect(churchRow).toHaveCount(0);
    await shot(page, "personal-first-day");
    const hidden = page.waitForResponse((response) => response.url().endsWith("/api/account/first-steps") && response.request().method() === "PUT");
    await card.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Hide First steps" }).click();
    expect((await hidden).ok()).toBe(true);
    await expect(churchRow).toBeVisible();
    await page.reload();
    await expect(page.locator("[data-first-steps]")).toHaveCount(0);
    await page.goto("/account/welcome?settings=account");
    const back = page.waitForResponse((response) => response.url().endsWith("/api/account/first-steps") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "Show First steps" }).click();
    expect((await back).ok()).toBe(true);
    await page.goto("/account/welcome");
    await expect(card).toBeVisible();
    // An old link to the earlier last page lands on a real one.
    await page.goto("/welcome/ready?goal=bible", { waitUntil: "commit" });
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
    // Back from the first question is the profile, by the browser's Back and by the round arrow.
    for (const back of [() => page.goBack(), () => page.getByRole("button", { name: "Back" }).click()]) {
      await back();
      await expect(page.getByLabel("Name")).toHaveValue("Ana Mendes");
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
    }
    for (const [name, id] of [["Church", "church"], ["Evangelist", "evangelist"], ["Missionary", "missionary"], ["Ministry or nonprofit", "ministry"], ["Christian creator", "creator"], ["Something else", "other"]]) {
      await page.getByRole("radio", { name }).click();
      await shot(page, `type-${id}`);
    }
    await lowPhone(page, "type");
    await page.getByRole("radio", { name: "Church" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    for (const [name, id] of [["Connect with my congregation", "connect"], ["Manage giving", "giving"], ["Build a community", "community"], ["Organize church events", "events"]]) {
      await page.getByRole("radio", { name }).click();
      await shot(page, `goal-${id}`);
    }
    await lowPhone(page, "goal");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Name your ministry" })).toBeVisible();
    await page.getByLabel("Name").fill("Grace Church");
    await page.getByLabel("Your address").fill("admin");
    await expect(page.getByText("This address cannot be used.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
    await page.getByLabel("Your address").fill(handle);
    await expect(page.getByText("This name is free")).toBeVisible();
    // A picture that cannot be used is said at once, not after the ministry is made.
    await page.getByLabel("Add your logo").setInputFiles({ name: "logo.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
    await expect(page.getByRole("alert").filter({ hasText: "Use a JPG, PNG or WebP image." })).toBeVisible();
    // A good beginning and broken content is refused here too.
    await page.getByLabel("Add your logo").setInputFiles({ name: "broken.png", mimeType: "image/png", buffer: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("not a picture from here on")]) });
    await expect(page.getByRole("alert").filter({ hasText: "This picture could not be opened. Choose another." })).toBeVisible();
    await page.getByLabel("Add your logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await sharp({ create: { width: 64, height: 64, channels: 3, background: "#2563eb" } }).png().toBuffer() });
    await expect(page.locator(".ob-logo img")).toBeVisible();
    await shot(page, "name");
    await expect(page.locator(".ob-camera")).toBeVisible();
    // Back and forward again keep what was typed.
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Name")).toHaveValue("Grace Church");
    await expect(page.getByLabel("Your address")).toHaveValue(handle);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
    await planPage(page);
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

/** A new person's way to the ministry questions, without the tour: Welcome, Skip, email, code, profile. */
async function toMinistryQuestions(page: Page, email: string, name: string) {
  await page.goto("/welcome");
  await page.getByRole("button", { name: /For my ministry/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await verify(page, email);
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
}
async function toName(page: Page, ministry: string) {
  await page.getByRole("radio", { name: "Church" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: "Manage giving" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill(ministry);
}
const mailbox = (tag: string) => `${tag}-${randomUUID().slice(0, 8)}@example.test`;
const signOut = (page: Page) => page.request.post("/api/auth/sign-out", { headers: { origin }, data: {} });

test("a reload keeps the step and the text; another person in the same tab sees none of it", async ({ browser }) => {
  test.setTimeout(600_000);
  const ana = mailbox("ana"), { context, page } = await visitor(browser, ana);
  try {
    await toMinistryQuestions(page, ana, "Ana Silva");
    // Back held on the profile, then on to the questions: Back still finds the profile, also after a reload.
    await page.goBack();
    await expect(page.getByLabel("Name")).toHaveValue("Ana Silva");
    // The new screen's heading takes focus on the next frame: a key pressed before that could land on it instead of the field.
    await expect(page.getByRole("heading", { level: 1, name: "Tell us who you are" })).toBeFocused();
    await page.getByLabel("Name").press("Enter");
    await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
    await page.goBack();
    await expect(page.getByLabel("Name")).toHaveValue("Ana Silva");
    await page.reload();
    await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
    await toName(page, "Ana Secret Church");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Name your ministry" })).toBeVisible();
    await expect(page.getByLabel("Name")).toHaveValue("Ana Secret Church");
    // The browser's own Back is the round arrow.
    await page.goBack();
    await expect(page.getByRole("heading", { name: "What comes first?" })).toBeVisible();
    // Arrow keys move and choose within a set.
    await page.getByRole("radio", { name: "Manage giving" }).press("ArrowDown");
    await expect(page.getByRole("radio", { name: "Build a community" })).toHaveAttribute("aria-checked", "true");
    await signOut(page);
    await page.goto("/welcome");
    await page.getByRole("button", { name: /For my ministry/ }).click();
    await page.getByRole("button", { name: "Skip" }).click();
    await expect(page.getByLabel("Email address")).toHaveValue("");
    expect(await page.evaluate(() => sessionStorage.getItem("harvest:first-run") ?? "")).not.toContain("Secret");
    const ben = mailbox("ben");
    await verify(page, ben);
    await expect(page.getByLabel("Name")).toHaveValue("");
    await page.getByLabel("Name").fill("Ben Okoro");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("radio", { name: "Church" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("radio", { name: "Manage giving" }).click();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByLabel("Name")).toHaveValue("");
  } finally { await context.close(); }
});

test("someone with a ministry and no profile signs in to their ministry, never to the profile step", async ({ browser }) => {
  test.setTimeout(600_000);
  const email = mailbox("staff"), { context, page } = await visitor(browser, email);
  try {
    await toMinistryQuestions(page, email, "Staff Person");
    await toName(page, "Cedar Church");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: "Start with Free" }).click();
    await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
    // A staff account from before profiles existed: the profile row is pending.
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    await admin.query("delete from user_profiles where user_id = (select id from users where email = $1)", [email]);
    await admin.end();
    await signOut(page);
    await context.clearCookies();
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/welcome");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByLabel("Email address").fill(email);
    // The same address just had a code: the server sends the next one after its cooldown.
    await page.waitForTimeout(61_000);
    const before = (await mails(email)).length;
    await page.getByRole("button", { name: "Continue" }).click();
    await expect.poll(async () => (await mails(email)).length).toBeGreaterThan(before);
    await page.getByLabel("Six-digit code").fill(await code(email));
    await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
  } finally { await context.close(); }
});

test("a lost answer when creating still ends on the ministry's Home, with its address and a logo that carries no photo data", async ({ browser }) => {
  test.setTimeout(600_000);
  const email = mailbox("lost"), { context, page } = await visitor(browser, email), handle = `lost-${randomUUID().slice(0, 6)}`, sent: Buffer[] = [];
  try {
    await toMinistryQuestions(page, email, "Lost Answer");
    await toName(page, "Harbour Church");
    await page.getByLabel("Your address").fill(handle);
    await expect(page.getByText("This name is free")).toBeVisible();
    await page.getByLabel("Add your logo").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg",
      buffer: await sharp({ create: { width: 64, height: 64, channels: 3, background: "#2563eb" } }).withExif({ IFD0: { Copyright: "secret-place-and-time" } }).jpeg().toBuffer() });
    await page.getByRole("button", { name: "Continue" }).click();
    page.on("request", (request) => { if (request.method() === "PUT" && !request.url().includes("/api/")) sent.push(request.postDataBuffer() ?? Buffer.alloc(0)); });
    // Another ministry of theirs is not taken for this one when "create" fails.
    await page.route("**/api/workspaces", (route) => route.request().method() === "POST" ? route.abort()
      : route.fulfill({ json: [{ tenantId: randomUUID(), role: "owner", name: "Other Church" }] }));
    await page.getByRole("button", { name: "Start with Free" }).click();
    await expect(page.getByText("We couldn’t create your ministry.")).toBeVisible();
    await page.unroute("**/api/workspaces");
    // The ministry is made, and the answer never arrives.
    await page.route("**/api/workspaces", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      await route.abort();
    });
    await context.setExtraHTTPHeaders({});
    await page.getByRole("button", { name: "Start with Free" }).click();
    await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home$/);
    const tenant = page.url().match(/workspaces\/([0-9a-f-]{36})/)![1];
    expect((await (await page.request.get(`/api/workspaces/${tenant}/link-in-bio?peek=1`)).json() as { handle: string | null }).handle).toBe(handle);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.some((bytes) => bytes.includes("secret-place-and-time"))).toBe(false);
  } finally { await context.close(); }
});

test("answers left halfway are finished on another device; the new ministry shows First steps, hidden and brought back in Settings", async ({ browser }) => {
  test.setTimeout(900_000);
  await mkdir(shots, { recursive: true });
  const email = mailbox("resume"), first = await visitor(browser, email), second = await visitor(browser, email);
  try {
    await toMinistryQuestions(first.page, email, "Rosa Lima");
    const kept = first.page.waitForResponse((response) => response.url().endsWith("/api/account/onboarding/resume") && response.request().postData()?.includes("Hope Chapel") === true);
    // The first save from the name step is held back: the later one must still be the one that stays.
    let held = false;
    await first.page.route("**/api/account/onboarding/resume", async (route) => {
      if (route.request().method() === "PUT" && !held && route.request().postData()?.includes("Hope Ch")) { held = true; await new Promise((done) => setTimeout(done, 3_000)); }
      await route.continue();
    });
    await toName(first.page, "Hope Ch");
    await first.page.waitForTimeout(800);
    await first.page.getByLabel("Name").fill("Hope Chapel");
    expect((await kept).ok()).toBe(true);
    // Another device: sign in, Home offers to go on.
    await second.page.goto("/welcome");
    await second.page.getByRole("button", { name: "Sign in" }).click();
    await second.page.getByLabel("Email address").fill(email);
    await second.page.waitForTimeout(61_000);
    const before = (await mails(email)).length;
    await second.page.getByRole("button", { name: "Continue" }).click();
    await expect.poll(async () => (await mails(email)).length).toBeGreaterThan(before);
    await second.page.getByLabel("Six-digit code").fill(await code(email));
    const card = second.page.locator("[data-finish-setup]").filter({ visible: true });
    await expect(card).toBeVisible();
    await shot(second.page, "finish-setup-card");
    await card.getByRole("link", { name: "Continue" }).click();
    await expect(second.page.getByLabel("Name")).toHaveValue("Hope Chapel");
    await second.page.getByRole("button", { name: "Continue" }).click();
    // "Tell me when it opens" is a toggle, kept until the ministry is made.
    await second.page.getByRole("button", { name: /^Pro / }).click();
    const wish = second.page.getByRole("button", { name: "Tell me when it opens" }).filter({ visible: true });
    await wish.click();
    await expect(second.page.getByRole("button", { name: "We’ll tell you" })).toHaveAttribute("aria-pressed", "true");
    await shot(second.page, "plan-wish");
    const made = second.page.waitForRequest((request) => request.method() === "POST" && request.url().endsWith("/api/workspaces"));
    await second.page.getByRole("button", { name: "Start with Free" }).click();
    expect((await made).postDataJSON()).toMatchObject({ wish: "pro", goal: "giving", setup: true });
    await expect(second.page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
    const tenant = second.page.url().match(/workspaces\/([0-9a-f-]{36})/)![1];
    const steps = second.page.locator("[data-first-steps]").filter({ visible: true });
    await expect(steps).toBeVisible();
    await expect(steps.locator("[data-first-step]").first()).toBeVisible();
    await shot(second.page, "first-steps");
    // Another goal, another list, from the same menu.
    await steps.getByRole("button", { name: "More" }).click();
    await expect(second.page.getByRole("menuitemcheckbox", { name: "Manage giving" })).toHaveAttribute("aria-checked", "true");
    await second.page.screenshot({ path: `${shots}/first-steps-menu.png` });
    await second.page.getByRole("menuitemcheckbox", { name: "Organize church events" }).click();
    await expect(steps.locator('[data-first-step="event"]')).toBeVisible();
    // A church's own step, and the trip link: the type is shown as chosen and nothing is made by opening it.
    await expect(steps.locator('[data-first-step="times"]')).toBeVisible();
    const writes: string[] = [];
    second.page.on("request", (request) => { if (request.method() === "POST" && request.url().includes("/campaigns")) writes.push(request.url()); });
    await second.page.goto(`/workspaces/${tenant}/campaigns/new?type=mission_trip`);
    await expect(second.page.getByRole("radio", { checked: true })).toHaveCount(1);
    await expect(second.page.getByRole("radio", { checked: true })).toContainText("Mission trip");
    expect(writes).toEqual([]);
    await second.page.goto(`/workspaces/${tenant}/home`);
    await steps.getByRole("button", { name: "More" }).click();
    const hidden = second.page.waitForResponse((response) => response.url().endsWith("/first-steps") && response.request().method() === "PUT");
    await second.page.getByRole("menuitem", { name: "Hide First steps" }).click();
    expect((await hidden).ok()).toBe(true);
    await expect(second.page.locator("[data-first-steps]")).toHaveCount(0);
    await second.page.reload();
    await expect(second.page.locator("[data-first-steps]")).toHaveCount(0);
    await second.page.goto(`/workspaces/${tenant}/home?settings=ministry/general`);
    // The goal can be changed here too, so a card that has finished or is hidden never traps it.
    const goalField = second.page.getByLabel("Change goal");
    await expect(goalField).toHaveValue("events");
    const chosen = second.page.waitForResponse((response) => response.url().endsWith("/first-steps") && response.request().method() === "PUT");
    await goalField.selectOption("connect");
    expect((await chosen).ok()).toBe(true);
    await second.page.screenshot({ path: `${shots}/first-steps-settings.png` });
    const show = second.page.getByRole("button", { name: "Show First steps" });
    const shown = second.page.waitForResponse((response) => response.url().endsWith("/first-steps") && response.request().method() === "PUT");
    await show.click();
    expect((await shown).ok()).toBe(true);
    await expect(show).toHaveCount(0);
    await second.page.goto(`/workspaces/${tenant}/home`);
    await expect(steps).toBeVisible();
    // The first device has nothing left to finish.
    await first.page.goto("/welcome");
    await expect(first.page.locator("[data-onboarding]")).toHaveCount(0);
  } finally { await first.context.close(); await second.context.close(); }
});

test("leaving for the code and reloading keeps only the address, in this tab, until signed in", async ({ browser }) => {
  test.setTimeout(600_000);
  const email = mailbox("away"), { context, page } = await visitor(browser, email);
  const kept = (on: Page) => on.evaluate(() => sessionStorage.getItem("harvest:first-run-email"));
  try {
    await page.goto("/welcome");
    await expect(page.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByLabel("Email address").fill(email);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await page.reload();
    await expect(page.locator("[data-onboarding='email'][data-ready]")).toBeVisible();
    await expect(page.getByLabel("Email address")).toHaveValue(email);
    // Another tab of the same browser is offered nothing.
    const other = await context.newPage();
    await other.goto("/welcome");
    await expect(other.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
    await other.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(other.getByLabel("Email address")).toHaveValue("");
    await other.close();
    // Signed in: the address is no longer kept. (A second code for one address waits a minute, so the earlier step's rule is cleared.)
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    await admin.query("delete from otp_cooldowns where email=$1", [email]);
    await admin.end();
    const sent = (await mails(email)).length;
    await page.getByRole("button", { name: "Continue" }).click();
    await expect.poll(async () => (await mails(email)).length).toBeGreaterThan(sent);
    await page.getByLabel("Six-digit code").fill(await code(email));
    await expect(page.locator("[data-onboarding='profile']")).toBeVisible();
    expect(await kept(page)).toBeNull();
  } finally { await context.close(); }
});
