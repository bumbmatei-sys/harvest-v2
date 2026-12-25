import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
// The privileged connection of the disposable database, written by the test server itself: it is there in CI as well as locally.
import { discoverAdmin } from "./helpers/discover";

// U09-07, what the first-run specs did not cover yet: leaving halfway and coming back, a slow connection, people and ministries from before, a lost save of
// the lists, and reduced motion. Phone and computer. Synthetic data only; nothing is sent.
const expect = base.configure({ timeout: 30_000 });
// No service worker: once one controls a reloaded page, a save can leave past `page.route`, and a save meant to be lost is then really made.
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", serviceWorkers: "block" });
const headers = { origin };

async function visitor(browser: Browser, width: number) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce",
    // Each person from their own address, so the limit on codes is not what is tested.
    extraHTTPHeaders: { "x-forwarded-for": `10.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}.${Math.floor(Math.random() * 250) + 1}` } });
  return { context, page: await context.newPage() };
}
const code = async (email: string) => {
  let found = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    found = lines.map((line) => JSON.parse(line) as { to: string; text: string }).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
    return found.length;
  }).toBe(6);
  return found;
};
const saved = (page: Page) => page.waitForResponse((response) => response.url().endsWith("/api/account/onboarding/resume") && response.request().method() === "PUT" && response.ok());
/** A new person through Welcome, code and profile to the ministry questions. */
async function toQuestions(page: Page, email: string) {
  await page.goto("/welcome");
  await page.getByRole("button", { name: /For my ministry/ }).click();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Six-digit code").fill(await code(email));
  await page.getByLabel("Name").fill("Ana Mendes");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What describes you best?" })).toBeVisible();
}
async function toPlan(page: Page, name: string) {
  await page.getByRole("radio", { name: "Church" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: "Manage giving" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Choose your plan" })).toBeVisible();
}
const shownCard = (page: Page) => page.locator("[data-first-steps]").filter({ visible: true });

for (const width of [390, 1440]) {
  test(`someone who leaves the questions halfway comes back to them, or lets them be, at ${width}px`, async ({ browser }) => {
    test.setTimeout(400_000);
    const email = `u09-left-${randomUUID()}@example.test`;
    const first = await visitor(browser, width);
    try {
      await toQuestions(first.page, email);
      await first.page.getByRole("radio", { name: "Church" }).click();
      const kept = saved(first.page);
      await first.page.getByRole("button", { name: "Continue" }).click();
      await kept;
    } finally { await first.context.close(); }

    // Days later, on another device: nothing was made, Home offers to go on, and going on lands on the question they left.
    const later = await visitor(browser, width);
    try {
      // The first code was asked for just now; move it past the one-minute wait.
      const admin = await discoverAdmin();
      try { await admin.q("update otp_cooldowns set sent_at = now() - interval '61 seconds' where email = $1", [email]); }
      finally { await admin.end(); }
      expect((await later.page.request.post("/api/auth/email-otp/send-verification-otp", { headers, data: { email, type: "sign-in" } })).status()).toBe(200);
      let again = "";
      await expect.poll(async () => { again = await code(email); return again.length; }).toBe(6);
      expect((await later.page.request.post("/api/auth/sign-in/email-otp", { headers, data: { email, otp: again } })).status()).toBe(200);
      expect(await (await later.page.request.get("/api/workspaces")).json()).toEqual([]);
      await later.page.goto("/account/welcome");
      const finish = later.page.locator("[data-finish-setup]").filter({ visible: true });
      await finish.getByRole("link", { name: "Continue" }).click();
      await expect(later.page.getByRole("heading", { level: 1, name: "What comes first?" })).toBeVisible();
      await expect(later.page.getByRole("radio", { name: "Manage giving" })).toBeVisible();
      // "Not now" is final: the offer goes and stays gone.
      await later.page.goto("/account/welcome");
      const gone = later.page.waitForResponse((response) => response.url().endsWith("/api/account/onboarding/resume") && response.request().method() === "DELETE");
      await finish.getByRole("button", { name: "Not now" }).click();
      expect((await gone).ok()).toBe(true);
      await later.page.reload();
      await expect(later.page.locator("[data-finish-setup]")).toHaveCount(0);
      expect(await (await later.page.request.get("/api/workspaces")).json()).toEqual([]);
    } finally { await later.context.close(); }
  });

  test(`a slow connection makes one ministry and shows it is working, at ${width}px`, async ({ browser }) => {
    test.setTimeout(400_000);
    const person = await visitor(browser, width);
    try {
      await toQuestions(person.page, `u09-slow-${randomUUID()}@example.test`);
      await toPlan(person.page, "Slow Road Church");
      let asked = 0;
      await person.page.route("**/api/workspaces", async (route) => {
        if (route.request().method() !== "POST") return route.fallback();
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 3_000));
        await route.continue();
      });
      const start = person.page.getByRole("button", { name: "Start with Free" });
      await start.click();
      // The button holds while the answer is on its way, so another tap does nothing.
      await expect(start).toBeDisabled();
      await start.click({ force: true });
      await expect(person.page).toHaveURL(/\/workspaces\/[0-9a-f-]{36}\/home/);
      expect(asked).toBe(1);
      expect(await (await person.page.request.get("/api/workspaces")).json()).toHaveLength(1);
    } finally { await person.context.close(); }
  });

  test(`people and ministries from before are offered nothing new, at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const email = `u09-before-${randomUUID()}@example.invalid`;
    await signIn(page, email);
    const admin = await discoverAdmin();
    // An account that had finished its profile before First steps existed, and a ministry made without the start.
    try {
      await admin.q("insert into user_profiles (user_id, onboarding_completed_at) select id, now() - interval '200 days' from users where email = $1 on conflict (user_id) do update set onboarding_completed_at = excluded.onboarding_completed_at, first_steps = null", [email]);
    } finally { await admin.end(); }
    await page.goto("/account/welcome");
    await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeAttached();
    await expect(page.locator("[data-first-steps], [data-finish-setup]")).toHaveCount(0);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Old Stone Church", audience: "church" } })).json()).tenantId as string;
    await page.goto(`/workspaces/${tenant}/home`);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("[data-first-steps]")).toHaveCount(0);
    expect((await page.request.get(`/api/workspaces/${tenant}/first-steps`)).status()).toBeLessThan(500);
    await page.goto(`/workspaces/${tenant}/home?settings=ministry/general`);
    await expect(page.getByRole("button", { name: "Show First steps" })).toHaveCount(0);
  });

  test(`a lost save of First steps and Next steps says so and works on the next try, at ${width}px`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await signIn(page, `u09-lost-${randomUUID()}@example.invalid`);
    const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Lantern Church", audience: "church", goal: "giving" } })).json()).tenantId as string;
    const hideIn = async (title: string) => {
      const card = shownCard(page);
      await expect(card.getByRole("heading", { name: title })).toBeVisible();
      let lost = 0;
      await page.route("**/first-steps", (route) => { if (route.request().method() !== "PUT") return route.fallback(); lost += 1; return route.abort("connectionfailed"); });
      await card.getByRole("button", { name: "More" }).click();
      await page.getByRole("menuitem", { name: "Hide First steps" }).click();
      // The save was the one that got lost; then the card comes back with a message: nothing was saved.
      await expect.poll(() => lost).toBe(1);
      await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
      await expect(card).toBeVisible();
      await page.unroute("**/first-steps");
      await page.reload();
      await expect(card).toBeVisible();
    };
    await page.goto(`/workspaces/${tenant}/home`);
    await hideIn("First steps");
    // The first list done (marked on this disposable database): the second list appears, and loses its save the same way.
    const admin = await discoverAdmin();
    try { await admin.q("update ministry_first_steps set steps_done = $2 where tenant_id = $1", [tenant, JSON.stringify(["ways", "gift", "receipt", "team"])]); }
    finally { await admin.end(); }
    await page.reload();
    await hideIn("Next steps");
    const done = page.waitForResponse((response) => response.url().endsWith("/first-steps") && response.request().method() === "PUT");
    await shownCard(page).getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Hide First steps" }).click();
    expect((await done).ok()).toBe(true);
    await page.reload();
    await expect(page.locator("[data-first-steps]")).toHaveCount(0);
  });

  test(`with reduced motion nothing moves through the welcome, at ${width}px`, async ({ browser }) => {
    test.setTimeout(300_000);
    const person = await visitor(browser, width);
    const moving = () => person.page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === "running" && Number(animation.effect?.getComputedTiming().duration) > 10).length);
    try {
      await person.page.goto("/welcome");
      await expect(person.page.locator("[data-onboarding='welcome'][data-ready]")).toBeVisible();
      expect(await moving()).toBe(0);
      await person.page.getByRole("button", { name: /For my ministry/ }).click();
      for (let step = 0; step < 3; step++) {
        await expect(person.page.locator("[data-onboarding='tour'] h1")).toBeVisible();
        expect(await moving()).toBe(0);
        await person.page.getByRole("button", { name: "Next", exact: true }).click();
      }
    } finally { await person.context.close(); }
  });
}
