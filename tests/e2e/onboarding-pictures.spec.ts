import { createHash, randomUUID } from "node:crypto";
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
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce", actionTimeout: 30_000, navigationTimeout: 120_000,
  // A framed page is otherwise drawn by its own process and pictured at half size.
  launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH, args: ["--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process"] } });

async function seedDemo(email: string) {
  const mailbox = process.env.HARVEST_E2E_MAILBOX!;
  const [database, admin, keys] = await Promise.all(["database", "admin", "crm-keys"].map((suffix) => readFile(`${mailbox}.${suffix}`, "utf8")));
  const { stdout } = await promisify(execFile)(process.execPath, ["node_modules/tsx/dist/cli.mjs", "--import", "./scripts/server-only-node.mjs", "scripts/demo-ministry-seed.ts"], {
    env: { ...process.env, ...JSON.parse(keys), NODE_ENV: "test", HARVEST_ENV: "test", HARVEST_DEMO_SEED: "1", HARVEST_DEMO_PRESENTATION: "1", DATABASE_URL: database, HARVEST_DEMO_ADMIN_URL: admin, HARVEST_DEMO_OWNER_EMAIL: email },
    timeout: 240_000 });
  return { ...JSON.parse(stdout.trim().split("\n").at(-1)!) as { tenantId: string }, admin };
}

const save = (png: Buffer, name: string, width: number) => sharp(png).resize({ width }).webp({ quality: 72 }).toFile(`${out}/${name}.webp`);

async function take(page: Page, name: string, path: string, ready?: (page: Page) => Promise<void>) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.goto(path);
    await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
    await ready?.(page);
    await page.evaluate((value) => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    // The development server's own badge is not part of the app.
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await save(await page.screenshot({ animations: "disabled" }), `${name}-${mode}`, 600);
  }
}


/** A soft landscape, drawn from numbers: covers and logos for the demo content, no photograph of anyone. */
const landscape = (hue: number, width = 1200, height = 800) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},62%,72%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},72%,86%)"/></linearGradient></defs>
<rect width="1200" height="800" fill="url(#s)"/><circle cx="${300 + (hue * 3) % 600}" cy="250" r="90" fill="hsl(45,90%,86%)"/>
<path d="M0 520C200 400 380 470 560 520S920 400 1200 480V800H0Z" fill="hsl(${(hue + 150) % 360},30%,52%)"/>
<path d="M0 640C260 540 480 620 700 660S1020 580 1200 620V800H0Z" fill="hsl(${(hue + 165) % 360},34%,38%)"/></svg>`)).png().toBuffer();

type Api = (method: "post" | "put" | "patch", url: string, data: unknown) => Promise<{ id: string; version: number } & Record<string, unknown>>;
const sender = (page: Page): Api => async (method, url, data) => {
  const response = await page.request[method](url, { headers: { origin, "Idempotency-Key": randomUUID() }, data });
  expect(response.ok(), `${method} ${url} ${await response.text()}`).toBe(true);
  return response.json();
};

/** One ready private file of a ministry, through the file service: a signed slot, the bytes, the server's check. */
async function upload(page: Page, api: string, name: string, mime: string, bytes: Buffer) {
  const send = sender(page);
  const made = await send("post", `${api}/files`, { name, mime, size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), visibility: "private" }) as unknown as
    { file: { id: string }; upload: { url: string; method: string; headers: Record<string, string> } };
  const put = await fetch(made.upload.url, { method: made.upload.method, headers: made.upload.headers, body: new Uint8Array(bytes) });
  expect(put.ok, `upload ${name} ${put.status}`).toBe(true);
  await send("post", `${api}/files/${made.file.id}/confirm`, {});
  return made.file.id;
}

const around = { latitude: 52.4862, longitude: -1.8904 };
/** A ministry's public church listing with its logo, placed near the pictured person, and verified the way the platform would. */
async function listChurch(page: Page, admin: string, tenant: string, name: string, hue: number, offset: number) {
  const api = `/api/workspaces/${tenant}`, send = sender(page);
  const logo = await upload(page, api, "logo.png", "image/png", await landscape(hue, 600, 600));
  await send("put", `${api}/profile`, { version: 0, published: true, fields: { name: { value: name, visibility: "public" }, logo: { value: logo, visibility: "public" } },
    locations: [{ name: "Main hall", address1: `${12 + offset} Station Road`, city: "Birmingham", country: "United Kingdom", primary: true, visibility: "public",
      latitude: around.latitude + offset * 0.011, longitude: around.longitude + offset * 0.014 }] });
  const saved = await send("put", `${api}/profile`, { version: (await (await page.request.get(`${api}/profile`)).json() as { version: number }).version, details: { denomination: ["Baptist", "Non-denominational", "Pentecostal", "Anglican", "Evangelical", "Methodist"][offset] } });
  expect(saved).toBeTruthy();
  await send("put", `${api}/church-directory`, { optedIn: true, publicVenues: true });
  const database = new Client({ connectionString: admin });
  await database.connect();
  await database.query("update church_directory_entries set verified_at = now() where tenant_id = $1", [tenant]);
  await database.end();
  return logo;
}

/** Forty-seven more members, their posts, comments and likes, written straight into the local test database: nothing here is a real person. */
async function fillCommunity(admin: string, tenant: string, slug: string) {
  const database = new Client({ connectionString: admin });
  await database.connect();
  const community = (await database.query<{ id: string }>("select id from communities where tenant_id = $1 and slug = $2", [tenant, slug])).rows[0].id;
  const category = (await database.query<{ id: string }>("select id from community_categories where community_id = $1 order by position limit 1", [community])).rows[0].id;
  const names = ["Maria Ionescu", "Daniel Stan", "Elena Radu", "Samuel Martin", "Lydia Carter", "Paul Neagu", "Sarah Webb", "Victor Shaw", "Esther Cole", "Noah Price"];
  const ids: string[] = [];
  for (let index = 0; index < 47; index++) {
    const id = `pictures-member-${tenant.slice(0, 8)}-${index}`;
    ids.push(id);
    await database.query("insert into users(id, name, email, email_verified) values ($1, $2, $3, true) on conflict do nothing", [id, index < names.length ? names[index] : `Member ${index + 1}`, `${id}@example.invalid`]);
    await database.query("insert into community_memberships(tenant_id, community_id, user_id, role, status, joined_at, adult_confirmed_at, rules_version_accepted) select $1, $2, $3, 'member', 'active', now(), now(), rules_version from communities where id = $2 on conflict do nothing", [tenant, community, id]);
    await database.query("insert into entitlements(tenant_id, user_id, resource_type, resource_id, source) values ($1, $2, 'community', $3, 'community_free_join')", [tenant, id, community]);
  }
  const posts = [["Sunday was so good", "Three new families stayed for lunch. Thank you to everyone who cooked."], ["Pray with us for Elena", "Surgery is on Friday. Please keep the family close in prayer."],
    ["Youth night moved to 7pm", "Same hall, a little later, and bring a friend."]];
  for (const [index, [title, text]] of posts.entries()) {
    const post = (await database.query<{ id: string }>("insert into community_posts(tenant_id, community_id, category_id, author_id, title, body, body_text, created_at) values ($1, $2, $3, $4, $5, $6, $7, now() - interval '2 hours' * (3 - $8)) returning id",
      [tenant, community, category, ids[index], title, JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }), text, index])).rows[0].id;
    for (let n = 0; n < 9 - index * 2; n++) await database.query("insert into community_likes(tenant_id, community_id, target_type, target_id, user_id) values ($1, $2, 'post', $3, $4)", [tenant, community, post, ids[5 + n]]);
    for (const [n, reply] of ["Amen, praying with you.", "So good to hear this!", "Count me in."].slice(0, 3 - index).entries())
      await database.query("insert into community_comments(tenant_id, community_id, post_id, author_id, body) values ($1, $2, $3, $4, $5)", [tenant, community, post, ids[20 + n], reply]);
  }
  // The demo ministry's own two opening posts are older, so the lively ones lead.
  await database.query("update community_posts set created_at = now() - interval '3 days' where community_id = $1 and not (author_id = any($2))", [community, ids]);
  // The pictured header counts every member, the ones written here too.
  await database.query("update communities set member_count = (select count(*) from community_memberships where community_id = $1 and status = 'active') where id = $1", [community]);
  await database.end();
}

const churchPage = `<!doctype html><meta name="viewport" content="width=device-width"><title>Hope Church</title>
<style>body{margin:0;font:17px/1.5 system-ui;color:#17223b;background:#fff}header{padding:64px 24px 40px;background:linear-gradient(#bcd4f6,#eef4fd)}h1{margin:0;font-size:34px}
article{margin:16px 20px;padding:18px;border-radius:18px;background:#f3f5f9}h2{margin:0 0 4px;font-size:19px}p{margin:0;color:#4a5670}</style>
<header><h1>Hope Church</h1><p>Sundays at 10:30. Everyone is welcome.</p></header>
<article><h2>This Sunday</h2><p>A morning of worship, then lunch together.</p></article><article><h2>Midweek groups</h2><p>Six homes, one for every part of town.</p></article>
<article><h2>Food shelf</h2><p>Open on Friday from 4 to 6 for anyone who needs it.</p></article><article><h2>Youth night</h2><p>Friday at 7 in the main hall.</p></article>`;

test("the onboarding pictures", async ({ page, browser }) => {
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
  const person = await one("select id as value from contacts where tenant_id = $1 and name = 'Daniel Stan'");
  const event = await one("select id as value from events where tenant_id = $1 order by starts_at limit 1");
  const community = await one("select slug as value from communities where tenant_id = $1 and name = 'Prayer Room'");
  const fund = await one("select id as value from fundraising_campaigns where tenant_id = $1 limit 1");
  await database.end();
  const root = `/workspaces/${tenantId}`, api = `/api${root}`, send = sender(page);
  // The signed upload from the browser helpers must not carry the test's forwarded address.
  await page.context().setExtraHTTPHeaders({});
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  await fillCommunity(admin, tenantId, community!);

  // A person with a whole record.
  await send("post", `${api}/fundraising/${fund}/gifts`, { amountCents: "7500", giftDate: day(-3), contactId: person, confirmed: true });
  await send("post", `${api}/crm/notes`, { target: "person", targetId: person, body: "Met after the service. Wants to help with the food shelf on Fridays." });
  await send("post", `${api}/crm/tasks`, { title: "Invite Daniel to the volunteers' dinner", dueAt: `${day(2)}T18:00:00Z`, contactId: person });

  // Projects with their work, and the forms that bring people in.
  for (const [name, type] of [["Night of hope", "conference"], ["Winter food drive", "conference"], ["Youth summer camp", "conference"], ["New roof for the hall", "conference"], ["Easter outreach", "conference"]])
    await send("post", `${api}/campaigns`, { name, type });
  for (const template of ["prayer", "visitor", "volunteer", "event", "feedback"]) await page.request.post(`${api}/crm/forms`, { headers: { origin }, data: { template, destination: { type: "people" } } });

  // Courses and products, each published with its own cover.
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj trailer<</Root 1 0 R>>\n%%EOF\n");
  const shelf = [["course", "Foundations of faith", 210], ["course", "Praying as a family", 20], ["course", "Serving with joy", 140], ["course", "New to faith", 180], ["course", "Marriage and home", 315], ["download", "Family prayer guide", 265], ["download", "Advent readings", 345], ["download", "Small group handbook", 90]] as const;
  for (const [index, [kind, title, hue]] of shelf.entries()) {
    const content = kind === "course"
      ? { sections: [{ title: "Week one", lessons: [{ title: "Where it begins", published: true, body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Read John 1 together." }] }] } }] }] }
      : { fileIds: [await upload(page, api, `guide-${index}.pdf`, "application/pdf", pdf)] };
    const item = await send("post", `${api}/catalog`, { kind, slug: `shelf-${index}-${tenantId.slice(0, 6)}`, title, ...content });
    const coverFileId = await upload(page, api, `cover-${index}.png`, "image/png", await landscape(hue));
    const dressed = await send("put", `${api}/catalog/${item.id}/publication`, { version: item.version, visibility: "public", coverFileId });
    await send("put", `${api}/catalog/${item.id}/state`, { version: dressed.version, state: "published" });
  }

  // Serving: three teams with a shift each.
  const me = (await (await page.request.get("/api/auth/get-session")).json() as { user: { id: string } }).user.id;
  for (const [index, [team, title]] of [["Welcome team", "Sunday service"], ["Worship team", "Evening prayer"], ["Food shelf", "Friday pantry"], ["Youth leaders", "Youth night"], ["Hosts", "Newcomers lunch"]].entries()) {
    const role = await send("post", `${api}/volunteers`, { action: "role", name: team });
    const slot = await send("post", `${api}/volunteers`, { action: "slot", roleId: role.id, title, startsAt: `${day(3 + index * 2)}T10:00:00Z`, endsAt: `${day(3 + index * 2)}T11:30:00Z`, needed: 4 });
    await send("post", `${api}/volunteers`, { action: "volunteer", roleId: role.id, userId: me, startDate: day(0) });
    await send("post", `${api}/volunteers`, { action: "assign", slotId: slot.id, userId: me });
  }

  // This church's listing and published page, and five more churches nearby.
  const logo = await listChurch(page, admin, tenantId, "Hope Church", 215, 0);
  const handle = `hope-${tenantId.slice(0, 6)}`;
  const page1 = await send("put", `${api}/link-in-bio`, { version: 0, handle, definition: { kind: "bio-v1", name: "Hope Church", bio: "A church family in the middle of town.", scheme: "auto", buttons: "filled", socials: [{ network: "youtube", url: "https://example.org/watch" }, { network: "instagram", url: "https://example.org/photos" }],
    blocks: [["give0001", "Give online"], ["visit001", "Plan your visit"], ["watch001", "Watch Sunday"], ["pray0001", "Ask for prayer"], ["group001", "Find a home group"]].map(([id, label]) => ({ type: "link", id, hidden: false, tab: "home", label, url: "https://example.org/hope", icon: null })) } });
  await send("post", `${api}/link-in-bio/publication`, { action: "publish", version: page1.version });
  for (const [index, name] of ["Riverside Chapel", "New Life Fellowship", "St Mark's Church", "Grace Assembly", "City Light Church"].entries()) {
    const context = await browser.newContext({ baseURL: origin });
    const other = await context.newPage();
    await signIn(other);
    const made = await sender(other)("post", "/api/workspaces", { name, audience: "church" }) as unknown as { tenantId: string };
    await context.setExtraHTTPHeaders({});
    await listChurch(other, admin, made.tenantId, name, 30 + index * 65, index + 1);
    await context.close();
  }
  expect(logo).toBeTruthy();

  // Where the pictured person stands: the same town as the churches (the headless browser has no position of its own).
  await page.addInitScript((coords) => { navigator.geolocation.getCurrentPosition = (done) => done({ coords: { ...coords, accuracy: 100 }, timestamp: Date.now() } as GeolocationPosition); }, around);
  await page.route("https://hopechurch.example/**", (route) => route.fulfill({ contentType: "text/html", body: churchPage }));

  // Ministry tour.
  await take(page, "home", `${root}/home`);
  await take(page, "person", `${root}/crm/people/${person}`);
  await take(page, "finances", `${root}/giving/ledger`);
  await take(page, "page", `/@${handle}`);
  await take(page, "products", `${root}/products`);
  await take(page, "community", `/communities/${community}/forum`);
  await take(page, "browser", `${root}/browser`, async (at) => {
    const address = at.getByRole("textbox").first();
    await address.fill("hopechurch.example");
    await address.press("Enter");
    await at.frameLocator("iframe").first().getByRole("heading", { name: "Hope Church" }).waitFor();
    // The hint about sites that refuse framing is not part of this picture.
    await at.getByRole("button", { name: /Dismiss|Close/ }).first().click({ timeout: 5000 }).catch(() => undefined);
    await at.waitForTimeout(1500);
  });
  // Ministry types and goals.
  await take(page, "event", `${root}/events/${event}`);
  await take(page, "people", `${root}/crm/people`);
  await take(page, "followups", `${root}/crm/forms`);
  await take(page, "giving", `${root}/giving/gifts`);
  await take(page, "budget", `${root}/campaigns`);
  await take(page, "course", `${root}/courses`);
  // Personal tour.
  await take(page, "bible", "/bible");
  await take(page, "churches", "/account/churches", async (at) => {
    const near = at.getByRole("button", { name: "Use my location" });
    if (await near.isVisible().catch(() => false)) await near.click();
    await at.locator("[data-church-distance]").first().waitFor();
  });
  await take(page, "serving", "/account/serving");
});
