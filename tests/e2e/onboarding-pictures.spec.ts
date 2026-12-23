import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { Client } from "pg";
import sharp from "sharp";
import { expect, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Makes the onboarding pictures (docs/design/reference/onboarding-new/README.md, "Pictures are the real app"): every screen is taken from the app with the
// demo ministry's synthetic content, at 390 x 844 at double size, light and dark; the two Welcome drawings come from the approved welcome.html.
// Not a test: run it again when a screen changes, with `npm run onboarding:pictures`, and commit what changed in public/onboarding/.
const out = "public/onboarding";
test.skip(process.env.HARVEST_ONBOARDING_PICTURES !== "1", "only makes pictures");
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000 });

async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return { ...JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string }, admin };
}

const save = (png: Buffer, name: string, width: number) => sharp(png).resize({ width }).webp({ quality: 72 }).toFile(`${out}/${name}.webp`);

async function take(page: Page, name: string, path: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    // The development server's own badge is not part of the app.
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await save(await page.screenshot({ animations: "disabled" }), `${name}-${mode}`, 600);
  }
}

test("the onboarding pictures", async ({ page }) => {
  test.setTimeout(1_800_000);
  await mkdir(out, { recursive: true });

  await page.goto(`file://${process.cwd()}/docs/design/reference/onboarding-new/welcome.html`);
  const art = page.locator('div[style*="height:222px"]');
  for (const [index, name] of ["welcome-me-light", "welcome-ministry-light", "welcome-me-dark", "welcome-ministry-dark"].entries())
    await save(await art.nth(index).screenshot(), name, 700);

  // The computer's Welcome has its own, larger drawings.
  await page.setViewportSize({ width: 1500, height: 960 });
  for (const mode of ["light", "dark"] as const) {
    await page.goto(`file://${process.cwd()}/docs/design/reference/onboarding-new/desktop-welcome-${mode}.html`);
    for (const [index, name] of ["me", "ministry"].entries()) await save(await page.locator('div[style*="height:440px"]').nth(index).screenshot(), `welcome-wide-${name}-${mode}`, 1064);
  }
  await page.setViewportSize({ width: 390, height: 844 });

  const email = await signIn(page);
  const { tenantId, admin } = await seedDemo(email);
  const database = new Client({ connectionString: admin });
  await database.connect();
  await database.query("update users set name = 'Anna Meyer' where email = $1", [email]);
  const one = async (query: string) => (await database.query<{ value: string }>(query, [tenantId])).rows[0]?.value;
  const person = await one("select id as value from contacts where tenant_id = $1 order by name limit 1");
  const event = await one("select id as value from events where tenant_id = $1 order by starts_at limit 1");
  const community = await one("select slug as value from communities where tenant_id = $1 order by slug limit 1");
  await database.end();
  const root = `/workspaces/${tenantId}`, api = `/api${root}`, headers = { origin };
  // What the demo ministry does not have yet, made through the app so each screen has something real on it.
  const send = async (method: "post" | "put", url: string, data: unknown, key = randomUUID()) => {
    const response = await page.request[method](url, { headers: { ...headers, "Idempotency-Key": key }, data });
    expect(response.ok(), `${url} ${await response.text()}`).toBe(true);
    return response.json() as Promise<{ id: string; version: number }>;
  };
  const project = await send("post", `${api}/campaigns`, { name: "Night of hope", type: "conference" });
  await send("post", `${api}/catalog`, { kind: "course", slug: `foundations-${tenantId.slice(0, 6)}`, title: "Foundations of faith", sections: [] });
  await send("post", `${api}/catalog`, { kind: "download", slug: `prayer-guide-${tenantId.slice(0, 6)}`, title: "Family prayer guide", fileIds: [] });
  const day = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
  const team = await send("post", `${api}/volunteers`, { action: "role", name: "Welcome team" });
  const slot = await send("post", `${api}/volunteers`, { action: "slot", roleId: team.id, title: "Sunday service", startsAt: `${day}T10:00:00Z`, endsAt: `${day}T11:30:00Z`, needed: 3 });
  const me = (await (await page.request.get("/api/auth/get-session")).json() as { user: { id: string } }).user.id;
  await send("post", `${api}/volunteers`, { action: "volunteer", roleId: team.id, userId: me, startDate: new Date().toISOString().slice(0, 10) });
  await send("post", `${api}/volunteers`, { action: "assign", slotId: slot.id, userId: me });
  await send("put", `${api}/profile`, { version: 0, published: true, fields: { name: { value: "Grace Community Church", visibility: "public" } },
    locations: [{ name: "Main hall", address1: "1 Example Road", city: "Exampleton", country: "Testland", primary: true, visibility: "public" }] });
  await send("put", `${api}/church-directory`, { optedIn: true, publicVenues: true });
  const verify = new Client({ connectionString: admin });
  await verify.connect();
  await verify.query("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenantId]);
  await verify.end();

  // Ministry tour, ministry types and goals.
  await take(page, "home", `${root}/home`);
  await take(page, "person", `${root}/crm/people/${person}`);
  await take(page, "finances", `${root}/giving/ledger`);
  // No connected accounts in the demo ministry, so the planner would be empty: the calendar stands in.
  await take(page, "planner", `${root}/calendar`);
  await take(page, "page", `${root}/link-in-bio`);
  await take(page, "products", `${root}/products`);
  await take(page, "community", `/communities/${community}/forum`);
  await take(page, "browser", `${root}/browser`);
  await take(page, "event", `${root}/events/${event}`);
  await take(page, "project", `${root}/campaigns/${project.id}`);
  // A newsletter needs a confirmed sender, which the demo ministry has not: the partners' list in People stands in.
  await take(page, "newsletter", `${root}/crm/people`);
  await take(page, "fundraiser", `${root}/giving/fundraising`);
  await take(page, "course", `${root}/courses`);
  await take(page, "giving", `${root}/giving/gifts`);
  // Personal tour.
  await take(page, "bible", "/bible");
  await take(page, "churches", "/account/churches");
  await take(page, "serving", "/account/serving");
});
