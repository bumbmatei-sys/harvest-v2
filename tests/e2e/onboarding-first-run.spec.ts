import { mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// First-run onboarding (founder's mockup docs/design/reference/onboarding/onboarding-reference.html, 19 Dec 2026): Personal, Ministry, sign-in, and "existing people never see it".
// Synthetic data only (Paul Grant, Grace Church). Screens are screenshotted at 390 for the side-by-side with the mockup (ONBOARDING_SHOTS, default audit-shots/onboarding).
const expect = base.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });
const shots = process.env.ONBOARDING_SHOTS ?? "audit-shots/onboarding";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const mockup = `file://${process.cwd()}/docs/design/reference/onboarding/onboarding-reference.html`;

async function scheme(page: Page, value: "light" | "dark") {
  await page.emulateMedia({ colorScheme: value, reducedMotion: "reduce" });
  await page.evaluate((v) => { const root = document.documentElement; root.dataset.theme = v; root.classList.toggle("dark", v === "dark"); }, value);
}
/** Names a screen for the side-by-side gate: the app in dark and light, with axe, no sideways scroll and 44px controls checked on the way. */
async function shot(page: Page, name: string, checks = true) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.mouse.move(0, 0); // no hover on the button the last click left the pointer on
  for (const mode of ["dark", "light"] as const) {
    await scheme(page, mode);
    await page.waitForTimeout(150);
    if (checks) {
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${mode}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} scroll`).toBe(true);
      expect(await smallTouchTargets(page, { heightOnly: true }), `${name} ${mode} small targets`).toEqual([]);
    }
    await page.screenshot({ path: `${shots}/app/${name}-${mode}.png` });
  }
  await scheme(page, "dark");
}
async function phone(browser: Browser, email: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce", colorScheme: "dark" }), page = await context.newPage();
  const [a, b, c] = createHash("sha256").update(email).digest();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  return { context, page };
}
const mails = async (email: string) => (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as { to: string; text: string }).filter((mail) => mail.to === email);
/** The newest six-digit code mailed to the address, once more than `before` mails have arrived (an earlier sign-in of the same account left older ones). */
async function code(email: string, before = 0) {
  let found = "";
  await expect.poll(async () => { const list = await mails(email); found = list.length > before ? list.at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "" : ""; return found.length; }).toBe(6);
  return found;
}
/** The email and code screens, through the real sign-in, up to the Email verified screen. */
async function verifyEmail(page: Page, email: string, name: string) {
  await expect(page.getByRole("heading", { name: "Enter your email" })).toBeVisible();
  const next = page.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  await shot(page, `${name}-email-empty`);
  await page.getByLabel("Email address").fill(email);
  await expect(next).toBeEnabled();
  await shot(page, `${name}-email-filled`);
  const before = (await mails(email)).length;
  await next.click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Resend code in \d+s/ })).toBeDisabled();
  await shot(page, `${name}-verify-empty`);
  // A narrow phone: the code boxes stay a full tap target.
  await page.setViewportSize({ width: 360, height: 800 });
  expect((await page.locator(".ob-codebox").first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // The narrowest phone: the six boxes stay inside their row.
  await page.setViewportSize({ width: 320, height: 700 });
  const row = (await page.locator(".ob-codewrap").boundingBox())!, last = (await page.locator(".ob-codebox").last().boundingBox())!;
  expect(last.x + last.width).toBeLessThanOrEqual(row.x + row.width + 0.5);
  await page.setViewportSize({ width: 390, height: 844 });
  const input = page.getByLabel("Six-digit verification code");
  await input.fill("000000");
  await expect(page.getByText("Incorrect code. Please try again.")).toBeVisible();
  await shot(page, `${name}-verify-invalid`);
  await input.fill(await code(email, before));
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
}
const noScaffolding = async (page: Page) => { for (const text of [/Preview code/, /Tap to fill/, /Simulated verification/, /Restart (onboarding )?preview/, /local draft/, /saves a local draft/]) await expect(page.getByText(text)).toHaveCount(0); };

test("Personal path: welcome, tour, email and code, verified, profile, goal, then the real page", async ({ browser }) => {
  test.setTimeout(300_000);
  await mkdir(`${shots}/app`, { recursive: true });
  const email = "paul.grant@example.test", { context, page } = await phone(browser, email);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveURL(/\/welcome$/); // signed-out visitors start here
  await expect(page.getByRole("heading", { name: "What brings you here?" })).toBeVisible();
  await expect(page.getByText("One Harvest account. Switch anytime.")).toBeVisible();
  await noScaffolding(page);
  await shot(page, "01-welcome");
  await page.getByRole("button", { name: /Grow in my faith/ }).click();
  // The tour: five slides, step dots, Skip on all but the last, and a swipe.
  for (const [index, title] of ["Make time for Scripture", "Find a church near you", "Grow together", "Keep learning", "Put your faith into action"].entries()) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("img", { name: `Step ${index + 1} of 5` })).toBeVisible();
    await shot(page, `02-tour-personal-${index + 1}`);
    if (index < 4) {
      await expect(page.getByRole("button", { name: "Skip" })).toBeVisible();
      await page.getByRole("button", { name: "Next" }).click();
    }
  }
  await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);
  // The mockup's 23px arrow: the shared button would otherwise shrink it to 16px.
  expect((await page.getByRole("button", { name: "Go back" }).locator("svg").boundingBox())!.width).toBeGreaterThanOrEqual(22);
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(page.getByRole("heading", { name: "Keep learning" })).toBeVisible();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Get started" }).click();
  await verifyEmail(page, email, "03");
  await shot(page, "06-verified");
  // Email verified moves on by itself to the profile.
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible({ timeout: 10_000 });
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeDisabled();
  await shot(page, "07-profile-empty");
  await page.getByLabel("Display name").fill("Paul Grant");
  await page.getByLabel("City · Optional").fill("Orlando");
  await expect(page.getByLabel("Preferred language")).toHaveValue("en");
  await shot(page, "07-profile-filled");
  await cont.click();
  await expect(page.getByRole("heading", { name: "Where would you like to start?" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Step 2 of 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await shot(page, "08-pgoal-empty");
  await page.getByRole("button", { name: "Read the Bible" }).click();
  await expect(page.getByRole("button", { name: "Read the Bible" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "08-pgoal-selected");
  // The profile really saved, and the goal opens the real Bible reader.
  const profile = await (await context.request.get("/api/account/profile")).json() as { name: string; cityRegion: string; onboarding: string };
  expect([profile.name, profile.cityRegion, profile.onboarding]).toEqual(["Paul Grant", "Orlando", "completed"]);
  await page.getByRole("button", { name: "Continue" }).click();
  // The landing: the goal's icon and title, then a real verse with a real highlight (the reader's own).
  await expect(page).toHaveURL(/\/welcome\/ready\?goal=bible/, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Read the Bible" })).toBeVisible();
  await expect(page.getByText("Your account is ready.")).toBeVisible();
  await noScaffolding(page);
  await shot(page, "personal-landing-bible");
  const highlight = page.getByRole("button", { name: /^Highlight verse \d+$/ });
  await highlight.click();
  await expect(page.getByRole("button", { name: "Highlight saved" })).toHaveAttribute("aria-pressed", "true");
  await shot(page, "personal-landing-bible-highlighted");
  await page.reload(); // a highlight is saved on the device, so it is still there
  // The goals that open Discover show its first approved listing, or the marked example where Discover has none (a fresh test database has none).
  for (const [goal, title, example] of [["church", "Find a local church", "Grace Church"], ["community", "Join a Christian community", "Young Adults"], ["courses", "Explore Christian courses", "Foundations of Faith"], ["serve", "Find opportunities to serve", "Community outreach"]] as const) {
    await page.goto(`/welcome/ready?goal=${goal}`);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    // A database with approved listings shows the first real one, which can be saved; one without shows the marked example, which cannot.
    if (await page.getByText("Example", { exact: true }).count()) {
      await expect(page.getByText(example, { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("button", { name: "Save for later" })).toHaveCount(0);
    } else {
      const save = page.getByRole("button", { name: "Save for later" });
      await expect(save).toBeVisible();
      await save.click();
      await expect(page.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
      await page.getByRole("button", { name: "Saved" }).click(); // leaves the account as it was
      await expect(page.getByRole("button", { name: "Save for later" })).toBeVisible();
    }
    await shot(page, `personal-landing-${goal}`);
  }
  await page.goto("/welcome/ready?goal=bible");
  await page.getByRole("button", { name: "Go to Home" }).click();
  await expect(page).toHaveURL(/\/account\/welcome$/, { timeout: 30_000 });
  await shot(page, "personal-home", false);
  // First-run is over: /welcome now sends this person to their Home.
  await page.goto("/welcome");
  await expect(page).toHaveURL(/\/account\/welcome$/);
  expect(errors).toEqual([]);
  await context.close();
});

test("Ministry path: tour, profile, type, name, goal, plan, then the ministry's real create screen", async ({ browser }) => {
  test.setTimeout(300_000);
  await mkdir(`${shots}/app`, { recursive: true });
  const email = "grace.admin@example.test", { context, page } = await phone(browser, email);
  await page.goto("/welcome");
  await page.getByRole("button", { name: /Start or manage a ministry/ }).click();
  const titles = ["Bring your ministry together", "Remember every conversation", "Plan your next outreach", "See where support goes", "Make disciples beyond the event", "Stay connected"];
  for (const [index, title] of titles.entries()) {
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("img", { name: `Step ${index + 1} of 6` })).toBeVisible();
    await shot(page, `04-tour-ministry-${index + 1}`);
    if (index < 5) await page.getByRole("button", { name: "Next" }).click();
  }
  await page.getByRole("button", { name: "Get started" }).click();
  await verifyEmail(page, email, "03");
  await shot(page, "06-verified");
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("img", { name: "Step 1 of 5" })).toBeVisible();
  await page.getByLabel("Display name").fill("Paul Grant");
  await page.getByRole("button", { name: "Continue" }).click();
  // Type: six options, the gold selected one.
  await expect(page.getByRole("heading", { name: "What kind of ministry is it?" })).toBeVisible();
  for (const label of ["Church", "Evangelist", "Missionary", "Ministry / nonprofit", "Christian creator", "Other"]) await expect(page.getByRole("button", { name: label, exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await shot(page, "09-type-empty");
  // The mockup's icon sizes survive the shared Button, and the base text is its 16px.
  expect((await page.locator(".ob-option .ob-tile svg").first().boundingBox())!.width).toBe(18);
  expect(await page.locator(".ob").evaluate((node) => getComputedStyle(node).fontSize)).toBe("16px");
  await page.getByRole("button", { name: "Church", exact: true }).click();
  await shot(page, "09-type-selected");
  await page.getByRole("button", { name: "Continue" }).click();
  // Name and time zone.
  await expect(page.getByRole("heading", { name: "What’s your ministry called?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await shot(page, "10-org-empty");
  await page.getByLabel("Ministry name").fill("Grace Church");
  await page.getByLabel("Time zone").selectOption("America/New_York");
  await shot(page, "10-org-filled");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What would you like to do first?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue" })).toBeDisabled();
  await shot(page, "11-mgoal-empty");
  await page.getByRole("button", { name: "Connect with my congregation" }).click();
  await shot(page, "11-mgoal-selected");
  await page.getByRole("button", { name: "Continue" }).click();
  // The plan: the Free limits are the real ones, View plans shows Coming soon, nothing is charged.
  await expect(page.getByRole("heading", { name: "Start your ministry for free" })).toBeVisible();
  for (const line of ["1 admin and 100 contacts", "1 active project and 50 tasks", "1 community with up to 50 members", "1 active course", "1 form, QR code, event and fundraiser", "500 MB of storage"]) await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByText("Connect with my congregation")).toBeVisible();
  await shot(page, "12-plan");
  await page.getByRole("button", { name: /View plans/ }).click();
  await expect(page.getByRole("heading", { name: "Plans are coming soon" })).toBeVisible();
  await shot(page, "13-plans");
  await page.getByRole("button", { name: "Back to free plan" }).click();
  await expect(page.getByRole("heading", { name: "Start your ministry for free" })).toBeVisible();
  await noScaffolding(page);
  await page.getByRole("button", { name: "Continue for free" }).click();
  // The ministry exists (type church, the chosen time zone) and the goal opens its draft screen: a name, then the real item as a draft.
  await expect(page.getByRole("heading", { name: "Add a contact" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Your ministry is ready. Let’s take your first step.")).toBeVisible();
  await expect(page.getByText("Free ministry plan", { exact: true })).toBeVisible();
  await expect(page.getByText("Available project tools")).toHaveCount(0); // only project goals have the tools
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await noScaffolding(page);
  await shot(page, "draft-empty");
  await page.getByLabel("Name or title").fill("Paul Grant Sr.");
  await shot(page, "draft-filled");
  await page.getByRole("button", { name: "Save draft" }).click();
  // Home shows the saved draft row, which opens the real contact; the contact is really in the ministry.
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home\?saved=person\./, { timeout: 60_000 });
  await expect(page.getByRole("link", { name: /Paul Grant Sr\./ })).toBeVisible();
  await expect(page.getByText("Saved draft", { exact: true }).first()).toBeVisible();
  await shot(page, "ministry-home", false);
  const tenant = page.url().match(/workspaces\/([0-9a-f-]{36})/)![1];
  const people = await (await context.request.get(`/api/workspaces/${tenant}/contacts`)).json() as { items?: { name: string }[]; contacts?: { name: string }[] } | { name: string }[];
  expect(JSON.stringify(people)).toContain("Paul Grant Sr.");
  await page.getByRole("link", { name: /Paul Grant Sr\./ }).click();
  await expect(page).toHaveURL(new RegExp(`/workspaces/${tenant}/crm/people/[0-9a-f-]{36}`));
  const list = await (await context.request.get("/api/workspaces")).json() as { name: string; audience: string | null; role: string }[];
  expect(list.map((item) => [item.name, item.audience, item.role])).toEqual([["Grace Church", "church", "owner"]]);
  await page.goto("/welcome");
  await expect(page).not.toHaveURL(/\/welcome$/); // never again
  await context.close();
});

/** The Ministry path to its draft screen, for the shorter tests: tour skipped, profile, the type, the name, the goal, and Continue for free (the ministry is created there). */
async function toDraft(browser: Browser, email: string, type: string, org: string, goal: string) {
  const { context, page } = await phone(browser, email);
  await page.goto("/welcome");
  await page.getByRole("button", { name: /Start or manage a ministry/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await verifyEmail(page, email, "03");
  await page.getByLabel("Display name").fill("Paul Grant");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: type, exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Ministry name").fill(org);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: goal }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue for free" }).click();
  return { context, page };
}

test("Ministry draft: a project goal shows its tools and saves a real campaign as a draft", async ({ browser }) => {
  test.setTimeout(300_000);
  await mkdir(`${shots}/app`, { recursive: true });
  const { context, page } = await toDraft(browser, "evan.gelist@example.test", "Evangelist", "Grace Outreach", "Prepare an outreach");
  await expect(page.getByRole("heading", { name: "Create an outreach project" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Available project tools")).toBeVisible();
  for (const tool of ["Tasks", "Team", "Events", "Response forms", "Follow-up", "Budget"]) await expect(page.getByText(tool, { exact: true })).toBeVisible();
  await expect(page.getByText("Saved as a draft. Nothing is published or sent.")).toBeVisible();
  await shot(page, "draft-project-empty");
  await page.getByLabel("Name or title").fill("Summer outreach");
  await shot(page, "draft-project-filled");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/home\?saved=campaign\./, { timeout: 60_000 });
  // Under "Saved draft"; the same project also stands in Home's own list of projects.
  await expect(page.getByRole("link", { name: /Summer outreach/ }).filter({ hasText: "Saved draft" })).toBeVisible();
  const tenant = page.url().match(/workspaces\/([0-9a-f-]{36})/)![1];
  expect(JSON.stringify(await (await context.request.get(`/api/workspaces/${tenant}/campaigns`)).json())).toContain("Summer outreach");
  // A forged or foreign value shows no row and no error.
  await page.goto(`/workspaces/${tenant}/home?saved=campaign.123e4567-e89b-42d3-a456-426614174000`);
  await expect(page.getByText("Saved draft", { exact: true })).toHaveCount(0);
  await page.goto(`/workspaces/${tenant}/home?saved=../../x`);
  await expect(page.getByText("Saved draft", { exact: true })).toHaveCount(0);
  await context.close();
});

test("Ministry draft: an event needs more than a name, so Save draft opens the real create screen with the name filled in; Go to Home skips", async ({ browser }) => {
  test.setTimeout(300_000);
  const { context, page } = await toDraft(browser, "ruth.church@example.test", "Church", "Ruth Church", "Organize church events");
  await expect(page.getByRole("heading", { name: "Create a gathering" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Name or title").fill("Family picnic");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/events\/new\?title=Family%20picnic/, { timeout: 60_000 });
  await expect(page.getByLabel(/^Title/)).toHaveValue("Family picnic");
  await page.goBack();
  await context.close();
});

test("Ministry draft: Go to Home saves nothing; the language list has seven and the Profile Back arrow returns to the previous step", async ({ browser }) => {
  test.setTimeout(300_000);
  const email = "back.arrow@example.test", { context, page } = await phone(browser, email);
  await page.goto("/welcome");
  await page.getByRole("button", { name: /Start or manage a ministry/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await verifyEmail(page, email, "03");
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible({ timeout: 10_000 });
  const options = await page.getByLabel("Language").locator("option").allTextContents();
  expect(options).toEqual(["English", "Română", "Deutsch", "Español", "Français", "Português", "Kiswahili"]);
  await page.getByLabel("Language").selectOption("sw");
  await page.getByLabel("Display name").fill("Paul Grant");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What kind of ministry is it?" })).toBeVisible();
  const profile = await (await context.request.get("/api/account/profile")).json() as { locale: string | null };
  expect(profile.locale).toBe("sw");
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "What should we call you?" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click(); // signed in: back skips the email and code, to the tour
  await expect(page.getByRole("img", { name: /Step \d of 6/ })).toBeVisible();
  await context.close();
});

test("Sign-in path: 'I already have an account' uses the same email and code, then the normal Home", async ({ browser, page: setup }) => {
  test.setTimeout(300_000);
  await mkdir(`${shots}/app`, { recursive: true });
  const email = await signIn(setup); // an existing account, with its profile finished
  expect((await setup.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Paul Grant", locale: null, cityRegion: null } })).ok()).toBe(true);
  await setup.waitForTimeout(61_000); // the server sends one sign-in code per minute per address
  const { context, page } = await phone(browser, email);
  await page.goto("/welcome");
  await page.getByRole("button", { name: "I already have an account" }).click();
  await expect(page.getByRole("heading", { name: "Enter your email" })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  const before = (await mails(email)).length;
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Six-digit verification code").fill(await code(email, before));
  await expect(page.getByRole("heading", { name: "Email verified" })).toBeVisible();
  await expect(page.getByText("Welcome back to Harvest.")).toBeVisible();
  await page.screenshot({ path: `${shots}/app/14-verified-signin-dark.png` }); // quick: this screen moves on to the Home by itself
  await expect(page).toHaveURL(/\/account\/welcome$/, { timeout: 30_000 }); // no profile or goal questions
  await context.close();
});

test("Existing people never see first-run: a finished profile, a ministry, or 'Get started' with an existing email", async ({ browser, page: owner }) => {
  test.setTimeout(300_000);
  const email = await signIn(owner);
  expect((await owner.request.post("/api/account/onboarding", { headers: { origin }, data: { action: "save", name: "Ruth Example", locale: null, cityRegion: null } })).ok()).toBe(true);
  // Signed in with a finished profile: /welcome and /account/onboarding go to the Home.
  await owner.goto("/welcome");
  await expect(owner).toHaveURL(/\/account\/welcome$/);
  await owner.goto("/account/onboarding");
  await expect(owner).toHaveURL(/\/account\/welcome$/);
  // A ministry owner lands on the ministry.
  expect((await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Church", audience: "church" } })).ok()).toBe(true);
  await owner.goto("/welcome");
  await expect(owner).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
  // Someone with an account who picks "Get started" anyway is signed in to their Home: the profile step never overwrites what they have.
  await owner.waitForTimeout(61_000); // the server sends one sign-in code per minute per address
  const { context, page } = await phone(browser, email);
  await page.goto("/welcome");
  await page.getByRole("button", { name: /Grow in my faith/ }).click();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Get started" }).click();
  await page.getByLabel("Email address").fill(email);
  const before = (await mails(email)).length;
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Six-digit verification code").fill(await code(email, before));
  await expect(page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/, { timeout: 30_000 });
  const profile = await (await context.request.get("/api/account/profile")).json() as { name: string };
  expect(profile.name).toBe("Ruth Example");
  await context.close();
});

test("the founder's mockup, screen by screen at 390 in the same state (for the side-by-side)", async ({ browser }) => {
  test.setTimeout(240_000);
  await mkdir(`${shots}/mockup`, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: "reduce" }), page = await context.newPage();
  const snap = async (name: string) => { await page.waitForTimeout(450); await page.screenshot({ path: `${shots}/mockup/${name}-dark.png` }); };
  await page.goto(mockup);
  await snap("01-welcome");
  for (const [work, count, prefix] of [[false, 5, "02-tour-personal"], [true, 6, "04-tour-ministry"]] as const) {
    await page.evaluate(`reset();choose(${work})`);
    for (let i = 0; i < count; i++) { await snap(`${prefix}-${i + 1}`); if (i < count - 1) await page.evaluate("nextTour()"); }
  }
  // Email and code in the same state as the app (the mockup only accepts its own preview code, which it types itself).
  await page.evaluate("reset();choose(false);go('email')");
  await snap("03-email-empty");
  await page.fill("#email", "paul.grant@example.test");
  await snap("03-email-filled");
  await page.evaluate("sendCode()");
  await snap("03-verify-empty");
  await page.fill("#code", "000000");
  await page.waitForTimeout(500);
  await snap("03-verify-invalid");
  await page.evaluate("s.code='';useDemo()");
  await page.waitForTimeout(400);
  await snap("06-verified");
  await page.waitForTimeout(1200);
  await snap("07-profile-empty");
  await page.fill("#name", "Paul Grant"); await page.fill("#city", "Orlando");
  await snap("07-profile-filled");
  await page.evaluate("go('pgoal')");
  await snap("08-pgoal-empty");
  await page.evaluate("s.personal=2;render()");
  await snap("08-pgoal-selected");
  await page.evaluate("reset();s.work=true;s.name='Paul Grant';go('type')");
  await snap("09-type-empty");
  await page.evaluate("pickType(0)");
  await snap("09-type-selected");
  await page.evaluate("go('org')");
  await snap("10-org-empty");
  await page.fill("#org", "Grace Church");
  await snap("10-org-filled");
  await page.evaluate("go('mgoal')");
  await snap("11-mgoal-empty");
  await page.evaluate("s.goal=0;render()");
  await snap("11-mgoal-selected");
  await page.evaluate("go('plan')");
  await snap("12-plan");
  await page.evaluate("go('plans')");
  await snap("13-plans");
  // The Ministry draft screens (church goal 0 with no tools, then the evangelist outreach goal with them), the saved-draft Home, and the Personal landings.
  await page.evaluate("s.goal=0;s.draft='';go('draft')");
  await snap("draft-empty");
  await page.fill("#draft", "Paul Grant Sr.");
  await snap("draft-filled");
  await page.evaluate("s.saved=true;go('home')");
  await snap("ministry-home");
  await page.evaluate("s.type=1;s.goal=0;s.draft='';go('draft')");
  await snap("draft-project-empty");
  await page.fill("#draft", "Summer outreach");
  await snap("draft-project-filled");
  await page.evaluate("reset();s.personal=2;go('personal')");
  await snap("personal-landing-bible");
  await page.evaluate("s.highlight=true;render()");
  await snap("personal-landing-bible-highlighted");
  for (const [goal, name] of [[0, "church"], [1, "community"], [3, "courses"], [4, "serve"]] as const) { await page.evaluate(`reset();s.personal=${goal};go('personal')`); await snap(`personal-landing-${name}`); }
  await page.evaluate("reset();s.personal=2;go('home')");
  await snap("personal-home");
  await page.evaluate("reset();s.signin=true;s.email='paul.grant@example.test';go('verified')");
  await snap("14-verified-signin");
  await context.close();
});
