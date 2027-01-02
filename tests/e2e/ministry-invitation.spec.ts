import { mkdir, readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as check, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// The ministry invitation link opens /invitations/accept with the token in the fragment. The page asks before anything changes,
// signs a signed-out visitor in and brings them back, and shows the route's outcome.
const expect = check.configure({ timeout: 30_000 });
const headers = { origin };
const shots = process.env.HARVEST_E2E_SHOTS ?? "test-results/ministry-invitation";
test.use({ actionTimeout: 30_000, reducedMotion: "reduce" });

/** Checks a state in light and dark at 1280 and 390 (axe, no sideways scroll, 44px targets) and saves the screenshots. */
async function verify(page: Page, name: string) {
  await mkdir(shots, { recursive: true });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    // The theme is resolved once on load; apply it the way the load script does, so the page keeps its state.
    await page.evaluate((mode) => { const root = document.documentElement; root.dataset.theme = mode; root.classList.toggle("dark", mode === "dark"); }, scheme);
    for (const width of [1280, 390]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await smallTouchTargets(page, { scope: "[data-invitation]" })).toEqual([]);
      if (width === 390) {
        // Full screen on a phone.
        const box = (await page.locator("[data-invitation]").boundingBox())!;
        expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, 390, 844]);
      }
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 1280, height: 900 });
}

async function person(browser: Browser, errors: string[]) {
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return { context, page };
}
const tokenOf = (url: string) => new URLSearchParams(new URL(url).hash.slice(1)).get("token")!;

test("an invitee opens the link, accepts and joins; an expired link says so", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  await signIn(page, `invite-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const invitee = await person(browser, errors);
  const email = await signIn(invitee.page, `invitee-${randomUUID()}@example.invalid`);
  const invite = async () => {
    const response = await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "member", grants: {} } });
    expect(response.status()).toBe(201);
    return await response.json() as { id: string; acceptUrl: string };
  };
  const posts: string[] = [];
  invitee.page.on("request", (request) => { if (request.method() !== "GET") posts.push(request.url()); });
  try {
    // Opening the link changes nothing and removes the token from the address bar.
    const first = await invite();
    expect(new URL(first.acceptUrl).pathname).toBe("/invitations/accept");
    await invitee.page.goto(first.acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "Grace Community Church invites you to the team" })).toBeVisible({ timeout: 60_000 });
    await expect(invitee.page.getByText("Your role: Member")).toBeVisible();
    await expect(invitee.page.locator("[data-invitation-for]")).toContainText("i•••@example.invalid");
    await expect(invitee.page.getByText(`Signed in as ${email}`)).toBeVisible();
    await expect.poll(() => new URL(invitee.page.url()).hash).toBe("");
    expect(posts.filter((url) => url.includes("/api/workspace-invitations/accept"))).toEqual([]);
    await verify(invitee.page, "ready");

    // On a short phone both answers are on the screen without scrolling, and nothing is lost behind them; there is one way back, not two.
    const card = invitee.page.locator("[data-invitation]");
    await expect(card.getByRole("button", { name: "Back", exact: true })).toHaveCount(1);
    await expect(card.getByRole("link", { name: "Close", exact: true })).toHaveCount(0);
    for (const height of [560, 640, 740]) {
      await invitee.page.setViewportSize({ width: 360, height });
      await invitee.page.evaluate(() => scrollTo(0, 0));
      for (const name of ["Join", "No, thank you"]) {
        const box = (await card.getByRole("button", { name, exact: true }).boundingBox())!;
        expect(box.y + box.height, `${name} at 360x${height}`).toBeLessThanOrEqual(height);
      }
      await invitee.page.screenshot({ path: `${shots}/ready-360x${height}.png` });
      await invitee.page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const note = (await invitee.page.locator("[data-invitation-for]").boundingBox())!, bar = (await invitee.page.locator("[data-invitation-actions]").boundingBox())!;
      expect(note.y + note.height, `the address line at 360x${height}`).toBeLessThanOrEqual(bar.y + 0.5);
    }
    // With text at twice the size the bar would cover most of the screen: it scrolls with the page instead, and covers nothing.
    const large = await invitee.page.addStyleTag({ content: "html { font-size: 200% !important; }" });
    for (const height of [560, 640]) {
      await invitee.page.setViewportSize({ width: 360, height });
      await invitee.page.evaluate(() => scrollTo(0, 0));
      const lines = (await invitee.page.locator("[data-invitation-for]").boundingBox())!, bar = (await invitee.page.locator("[data-invitation-actions]").boundingBox())!;
      expect(bar.y, `the bar follows the invitation at 360x${height}, large text`).toBeGreaterThanOrEqual(lines.y + lines.height - 0.5);
      await invitee.page.screenshot({ path: `${shots}/ready-360x${height}-large.png` });
      await card.getByRole("button", { name: "Join", exact: true }).scrollIntoViewIfNeeded();
      await expect(card.getByRole("button", { name: "Join", exact: true })).toBeInViewport({ ratio: 1 });
    }
    await large.evaluate((node) => (node as HTMLElement).remove());
    await invitee.page.setViewportSize({ width: 1280, height: 900 });

    const answer = invitee.page.waitForResponse((response) => response.url().endsWith("/api/workspace-invitations/accept"));
    await invitee.page.getByRole("button", { name: "Join", exact: true }).click();
    expect(await (await answer).json()).toEqual({ tenantId: tenant, role: "member", joined: true });
    await expect(invitee.page.getByRole("heading", { name: "You joined" })).toBeVisible();
    await verify(invitee.page, "accepted");
    await invitee.page.getByRole("link", { name: "Open ministry" }).click();
    await expect(invitee.page).toHaveURL(new RegExp(`/workspaces/${tenant}`));
    const ministries = await (await invitee.page.request.get("/api/workspaces")).json() as { tenantId: string }[];
    expect(ministries.map((w) => w.tenantId)).toContain(tenant);

    // The same link again: one neutral page, with a way on and no second join.
    await invitee.page.goto(first.acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
    await expect(invitee.page.getByRole("link", { name: "Go to Harvest" })).toBeVisible();

    // An expired invitation.
    const second = await invite();
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try {
      await admin.query("update workspace_invitations set created_at = created_at - interval '15 days', expires_at = expires_at - interval '15 days' where id=$1", [second.id]);
    } finally { await admin.end(); }
    await invitee.page.goto(second.acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
    await expect(invitee.page.getByText("Grace Community Church")).toHaveCount(0);
    await expect(invitee.page.getByRole("link", { name: "Go to Harvest" })).toBeVisible();
    await verify(invitee.page, "expired");

    // Taken back, and no thank you. Neither screen names the ministry once it is closed.
    const third = await invite();
    expect((await page.request.delete(`/api/workspaces/${tenant}/invitations/${third.id}`, { headers })).ok()).toBe(true);
    await invitee.page.goto(third.acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
    await expect(invitee.page.getByText("Grace Community Church")).toHaveCount(0);
    const fourth = await invite();
    // Someone else holding the link sees only the masked address.
    const other = await person(browser, errors);
    await signIn(other.page, `other-${randomUUID()}@example.invalid`);
    await other.page.goto(fourth.acceptUrl);
    await expect(other.page.getByRole("heading", { name: "This invitation is for another account" })).toBeVisible();
    await expect(other.page.getByText("Grace Community Church")).toHaveCount(0);
    await expect(other.page.getByText(email)).toHaveCount(0);
    await verify(other.page, "other-account");
    await other.context.close();
    await invitee.page.goto(fourth.acceptUrl);
    await invitee.page.getByRole("button", { name: "No, thank you" }).click();
    await expect(invitee.page.getByRole("heading", { name: "You said no" })).toBeVisible();
    // The team sees "Said no", not "Revoked", and may invite again.
    const listed = await (await page.request.get(`/api/workspaces/${tenant}/invitations`)).json() as { id: string; status: string }[];
    expect(listed.find((entry) => entry.id === fourth.id)?.status).toBe("declined");
    await invitee.page.goto(fourth.acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "This invitation can't be used" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await invitee.context.close(); }
});

test("an invitation that could not be read is kept and can be tried again", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  await signIn(page, `invite-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Mission", audience: "church" } })).json()).tenantId as string;
  const email = `invitee-${randomUUID()}@example.invalid`;
  const { acceptUrl } = await (await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "member", grants: {} } })).json() as { acceptUrl: string };
  const invitee = await person(browser, errors);
  try {
    await signIn(invitee.page, email);
    let fail = true;
    await invitee.page.route("**/api/workspace-invitations/preview", (route) => fail ? route.abort() : route.continue());
    await invitee.page.goto(acceptUrl);
    await expect(invitee.page.getByRole("heading", { name: "We couldn't open your invitation" })).toBeVisible({ timeout: 60_000 });
    // A reload keeps it too: the answer never came, so the link is not spent.
    await invitee.page.reload();
    await expect(invitee.page.getByRole("button", { name: "Try again" })).toBeVisible();
    fail = false;
    await invitee.page.getByRole("button", { name: "Try again" }).click();
    await expect(invitee.page.getByRole("heading", { name: "Hope Mission invites you to the team" })).toBeVisible();
  } finally { await invitee.context.close(); }
});

test("a signed-out visitor is signed in and brought back to the invitation", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  await signIn(page, `invite-owner-${randomUUID()}@example.invalid`);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Hope Mission", audience: "church" } })).json()).tenantId as string;
  const email = `invitee-${randomUUID()}@example.invalid`;
  const invite = await page.request.post(`/api/workspaces/${tenant}/invitations`, { headers, data: { email, role: "member", grants: {} } });
  expect(invite.status()).toBe(201);
  const { acceptUrl } = await invite.json() as { acceptUrl: string };
  const visitor = await person(browser, errors);
  const [a, b, c] = createHash("sha256").update(email).digest();
  await visitor.context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${a}.${b}.${c}` });
  const v = visitor.page;
  const sent: string[] = [];
  v.on("request", (request) => sent.push(request.url()));
  try {
    await v.goto(acceptUrl);
    await expect(v.getByRole("heading", { name: "Sign in to see your invitation" })).toBeVisible({ timeout: 60_000 });
    await expect(v.getByText("Hope Mission")).toHaveCount(0);
    await v.getByRole("link", { name: "Sign in", exact: true }).click();
    await expect(v).toHaveURL(/\/sign-in\?next=%2Finvitations%2Faccept$/);
    // The token waits in this tab's session storage; it is never in an address the server receives.
    expect(await v.evaluate(() => sessionStorage.getItem("harvest.ministry-invitation"))).toBe(tokenOf(acceptUrl));
    expect(sent.filter((url) => url.includes(tokenOf(acceptUrl)))).toEqual([]);

    await v.getByLabel("Email address", { exact: true }).fill(email);
    await v.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(v.getByLabel("Six-digit code", { exact: true })).toBeVisible();
    let code = "";
    await expect.poll(async () => {
      const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
      code = lines.map((line) => JSON.parse(line)).filter((mail) => mail.to === email).at(-1)?.text.match(/\b\d{6}\b/)?.[0] ?? "";
      return code.length;
    }).toBe(6);
    // The sixth digit signs in by itself (decision G8); no second click.
    await v.getByLabel("Six-digit code", { exact: true }).fill(code);

    await expect(v).toHaveURL(/\/invitations\/accept$/);
    await expect(v.getByRole("heading", { name: "Hope Mission invites you to the team" })).toBeVisible({ timeout: 60_000 });
    await expect(v.getByText(`Signed in as ${email}`)).toBeVisible();
    expect(await v.evaluate(() => sessionStorage.getItem("harvest.ministry-invitation"))).toBeNull();
    await v.getByRole("button", { name: "Join", exact: true }).click();
    await expect(v.getByRole("heading", { name: "You joined" })).toBeVisible();
    await v.getByRole("link", { name: "Open ministry" }).click();
    await expect(v).toHaveURL(new RegExp(`/workspaces/${tenant}`));
    expect(sent.filter((url) => url.includes(tokenOf(acceptUrl)))).toEqual([]);
    expect(errors).toEqual([]);
  } finally { await visitor.context.close(); }
});
