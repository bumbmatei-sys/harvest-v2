import { mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { Client } from "pg";
import { expect as base, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { phoneListOrderProblems } from "./helpers/phone-list-order";
import { phonePageEntry, unifiedNavOn } from "./helpers/unified-nav";

// Phone batch 2, area 2 (M8 Store on phones, founder approval 10 Dec 2026): the course and download editor (form-layout21 rail and footer, lesson
// rows full screen, More menu), Communities (list-block29 rows, full-screen New community, the editor's steps as pills and its More menu), and the
// Store tab's new Your access and Analytics sections, at 390 and 360, light and dark (axe, 44px targets, no sideways scroll), and 1440 where the
// desktop screens stay as they were. Synthetic data only (@example.invalid). Screenshots go to M8_SHOTS; never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const dir = process.env.M8_SHOTS ?? "test-results/m8-shots";
const mail = () => `m8-${randomUUID()}@example.invalid`;
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const lesson = (title: string, published: boolean) => ({ title, published, body: doc(title), videoUrl: null, attachmentFileIds: [], scripture: null, outline: [] });
/** The dev server renders first and hydrates after: a click before React attaches is lost. */
const hydrated = (page: Page) => page.waitForFunction(() => { const field = document.querySelector("main button"); return !!field && Object.keys(field).some((key) => key.startsWith("__reactProps")); });

async function scheme(page: Page, mode: "light" | "dark") {
  await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
  await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
  await settleForAxe(page);
}
async function audit(page: Page, name: string, phone = true) {
  expect.soft(await page.locator("nextjs-portal").evaluateAll((portals) => portals.map((portal) => portal.shadowRoot?.textContent ?? "").filter((text) => /Issue/.test(text))), `${name} dev issues`).toEqual([]);
  for (const mode of ["light", "dark"] as const) {
    await scheme(page, mode);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${name} ${mode} sideways scroll`).toBe(true);
    if (phone) expect.soft(await smallTouchTargets(page, { scope: "[data-shell-content]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-${mode}.png`, fullPage: true });
  }
  await scheme(page, "light");
}
async function phoneOf(browser: Browser, owner: Page, width = 390) {
  const context = await browser.newContext({ storageState: await owner.context().storageState(), viewport: { width, height: 844 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  return context.newPage();
}

test("M8 on phones: catalog editor, communities, Your access and Analytics; desktop unchanged", async ({ page, browser }) => {
  test.setTimeout(900_000);
  await mkdir(dir, { recursive: true });
  const email = await signIn(page, mail());
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Grace Owner", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${tenant}`, stamp = Date.now().toString(36);
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const owner = (await admin.query<{ id: string }>("select id from users where email = $1", [email])).rows[0].id;
    // A published course with two lessons, a published download with one ready file, and a published community.
    const course = await (await page.request.post(`/api/workspaces/${tenant}/catalog`, { headers: { origin }, data: { kind: "course", title: "Bible basics", slug: `bible-basics-${stamp}`, summary: "Start here",
      visibility: "listed", labels: { level: null, section: null, lesson: null }, sections: [{ title: "", lessons: [lesson("Welcome", true), lesson("Prayer", false)] }] } })).json() as { id: string; version: number };
    expect((await page.request.put(`/api/workspaces/${tenant}/catalog/${course.id}/state`, { headers: { origin }, data: { version: course.version, state: "published" } })).status()).toBe(200);
    const product = randomUUID(), file = randomUUID(), circle = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Young adults", slug: `young-${stamp}` } })).json()).id as string;
    await admin.query("insert into catalog_items (tenant_id,id,slug,title,kind,state,visibility) values ($1,$2,$3,'Prayer guide','download','published','listed')", [tenant, product, `prayer-guide-${stamp}`]);
    await admin.query(`insert into files (tenant_id,id,owner_id,key,name,mime,size,checksum,status) values ($1,$2,$3,$4,'Prayer guide.pdf','application/pdf',10,repeat('a',64),'ready')`, [tenant, file, owner, `workspaces/${tenant}/files/${file}`]);
    await admin.query("insert into catalog_files (tenant_id,item_id,file_id,position) values ($1,$2,$3,0)", [tenant, product, file]);
    await admin.query("update communities set status = 'published', first_published_at = now() where id = $1", [circle]);
    // The owner's own access, and five synthetic learners and members so the 30-day figures pass the small-number rule.
    await admin.query("insert into catalog_enrolments (tenant_id,item_id,user_id) values ($1,$2,$4), ($1,$3,$4)", [tenant, course.id, product, owner]);
    await admin.query(`insert into entitlements (tenant_id,user_id,resource_type,resource_id,catalog_item_id,source) values
      ($1,$2,'course',$3,$3,'free_enrolment'), ($1,$2,'product',$4,$4,'free_enrolment')`, [tenant, owner, course.id, product]);
    await admin.query("insert into community_memberships (tenant_id,community_id,user_id,status,joined_at) values ($1,$2,$3,'active',now()) on conflict (tenant_id, community_id, user_id) do update set status = 'active', joined_at = now()", [tenant, circle, owner]);
    for (let i = 0; i < 5; i++) {
      const id = `m8-learner-${stamp}-${i}`;
      await admin.query("insert into users (id,name,email) values ($1,$2,$3)", [id, `Learner ${i}`, `${id}@example.invalid`]);
      await admin.query("insert into catalog_enrolments (tenant_id,item_id,user_id) values ($1,$2,$3)", [tenant, course.id, id]);
      await admin.query("insert into community_memberships (tenant_id,community_id,user_id,status,joined_at) values ($1,$2,$3,'active',now())", [tenant, circle, id]);
    }

    const phone = await phoneOf(browser, page);
    // Your access (Eden 26): community and course cover cards, the course's progress, then the download's files; the Store tab has three sections.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/store/access`);
      await expect(phone.locator("[data-store-access] [data-slot=listing-owned-card]")).toHaveCount(2);
      await expect(phone.locator("[data-access-section=communities]")).toContainText("Young adults");
      await expect(phone.locator("[data-access-section=courses]")).toContainText("Course · 0 of 1 lessons");
      await expect(phone.locator("[data-access-download]")).toContainText("Prayer guide.pdf");
      await expect(phone.locator("[data-phone-count]")).toHaveText("3 items");
      await audit(phone, `access-${width}`);
    }
    // Your access is a page of Manage's Products section with the unified menu (a tab), the Store tab's own section before.
    if (unifiedNavOn) {
      await expect(phone.locator('[data-phone-sections] [aria-current="page"]')).toHaveText("Your access"); // the open tab names the open page (the page menu)
      await expect(await phonePageEntry(phone, "Your access")).toHaveAttribute("aria-current", "page");
    } else {
      await expect(phone.locator("[data-phone-sections] [data-phone-section-segment]")).toHaveText(["Selling", "Your access", "Analytics"]);
      await expect(phone.locator('[data-phone-sections] [aria-current="page"]')).toHaveText("Your access");
    }
    await phone.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Downloads" }).click();
    await expect(phone).toHaveURL(/show=downloads/);
    await expect(phone.locator("[data-slot=listing-owned-card]")).toHaveCount(0);
    await expect(phone.locator("[data-phone-count]")).toHaveText("1 item");
    await phone.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Communities" }).click();
    await expect(phone.locator("[data-slot=listing-owned-card]")).toHaveCount(1);
    await audit(phone, "access-390-communities");
    // The page pills and tabs float over the content (the founder-approved phone dock, 4 Dec 2026); the shell keeps the page's end clear of them.
    await phone.goto(`${root}/store/access`);
    const last = phone.locator("[data-access-download]").last();
    await last.scrollIntoViewIfNeeded();
    await phone.locator("#main-content").evaluate((main) => main.scrollTo(0, main.scrollHeight));
    const dockTop = await phone.locator("[data-phone-dock]").evaluate((dock) => dock.getBoundingClientRect().top);
    expect((await last.boundingBox())!.y + (await last.boundingBox())!.height).toBeLessThanOrEqual(dockTop);

    // Analytics, small counts first: the download has one enrolment, so the server withholds its row and every day with activity; the enrolments
    // total includes it and is withheld too (so no shown row can be subtracted from it), and the chart shows its hidden state, never a flat line.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/store/analytics`);
    const enrolments = phone.locator('[data-testid=stat-card][data-metric="Enrolments"]'), joins = phone.locator('[data-testid=stat-card][data-metric="Community joins"]');
    await expect(enrolments).toContainText("Hidden: includes a count under 5");
    await expect(enrolments.locator("[data-testid=stat-value]")).toHaveCount(0);
    await expect(joins.locator("[data-testid=stat-value]")).toHaveText("6");
    await expect(phone.getByTestId("series-unavailable")).toHaveText("Hidden: too few on some days to show.");
    await expect(phone.getByTestId("store-top-items").getByRole("listitem")).toHaveText([/Bible basics.*6/, /Young adults.*6/, /Prayer guide.*Fewer than 5/]);
    await audit(phone, "analytics-390-withheld");
    // Four more downloads: every count is 5 or more, so the pair, the daily series and every row are shown.
    for (let i = 1; i < 5; i++) {
      const id = `m8-learner-${stamp}-${i}`;
      await admin.query("insert into catalog_enrolments (tenant_id,item_id,user_id) values ($1,$2,$3)", [tenant, product, id]);
    }
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/store/analytics`);
      await expect(enrolments.locator("[data-testid=stat-value]")).toHaveText("11");
      await expect(joins.locator("[data-testid=stat-value]")).toHaveText("6");
      await expect(phone.locator("[data-testid=series-chart]")).toBeVisible();
      await expect(phone.getByTestId("store-top-items").getByRole("listitem")).toHaveText([/Bible basics.*6/, /Young adults.*6/, /Prayer guide.*5/]);
      await audit(phone, `analytics-${width}`);
    }

    // The course editor: form-layout21's numbered rail (WizardLayout's Back and Next), More in the top bar, lessons as rows that open full screen.
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/products/${course.id}`);
    await hydrated(phone);
    const rail = phone.locator("[data-editor-phone-steps] [data-layout=rail]");
    await expect(rail).toBeVisible();
    await expect(phone.locator("[data-slot=editor-step-bar]")).toHaveCount(0);
    await expect(phone.locator("main [data-slot=breadcrumb]")).toBeHidden();
    await expect(phone.getByRole("button", { name: "Archive" })).toBeHidden();
    await audit(phone, "editor-390-details");
    await phone.getByRole("button", { name: "More actions" }).click();
    for (const name of ["Open page", "Back to draft", "Archive"]) await expect(phone.getByRole("menuitem", { name })).toBeVisible();
    await phone.screenshot({ path: `${dir}/editor-390-more.png` });
    await phone.keyboard.press("Escape");
    await phone.locator("main").getByRole("button", { name: "Next", exact: true }).click();
    await expect(rail.locator('[aria-current="step"]')).toContainText("Lessons");
    await expect(phone.locator("[data-lesson-row]")).toHaveCount(2);
    await expect(phone.locator("[data-course-names-row]")).toBeVisible();
    await audit(phone, "editor-390-lessons");
    await phone.locator("[data-lesson-row]").first().click();
    const sheet = phone.locator("[data-lesson-sheet]");
    await expect(sheet.getByLabel("Title of lesson 1")).toHaveValue("Welcome");
    await expect(sheet.getByRole("textbox", { name: "Content of lesson 1" })).toBeVisible();
    await sheet.getByLabel("Title of lesson 1").fill("Welcome home");
    await phone.screenshot({ path: `${dir}/editor-390-lesson-sheet.png` });
    await sheet.getByRole("button", { name: "Back" }).click();
    await expect(phone.locator("[data-lesson-row]").first()).toContainText("Welcome home");
    await phone.locator("[data-course-names-row]").click();
    await expect(phone.getByRole("dialog").getByLabel("Lesson name")).toBeVisible();
    await phone.screenshot({ path: `${dir}/editor-390-names.png` });
    await phone.getByRole("dialog").getByRole("button", { name: "Back" }).click();
    await rail.getByRole("button", { name: /Publish/ }).click();
    await expect(rail.locator('[aria-current="step"]')).toContainText("Publish");
    await phone.setViewportSize({ width: 360, height: 844 });
    await audit(phone, "editor-360-publish");
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/products/new/download`);
    await expect(phone.locator("[data-editor-phone-steps] [data-layout=rail]")).toBeVisible();
    await audit(phone, "editor-390-new-download");

    // Communities: list-block29 rows, New community full screen, the editor's steps as pills, its More menu with Points, no breadcrumb.
    for (const width of [390, 360]) {
      await phone.setViewportSize({ width, height: 844 });
      await phone.goto(`${root}/communities`);
      await expect(phone.locator(`[data-community-row="${circle}"]`)).toContainText("Young adults");
      expect(await phoneListOrderProblems(phone), `communities ${width} header order`).toEqual([]);
      await audit(phone, `communities-${width}`);
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.goto(`${root}/communities?create=community`);
    const create = phone.getByRole("dialog", { name: "New community" });
    await expect(create).toBeVisible();
    expect((await create.boundingBox())?.width).toBe(390);
    await audit(phone, "communities-390-new");
    await phone.goto(`${root}/communities/${circle}/edit`);
    await hydrated(phone);
    const pills = phone.locator("[data-editor-phone-steps] [data-phone-pages]");
    await expect(pills).toBeVisible();
    await expect(phone.locator("main [data-slot=breadcrumb]")).toBeHidden();
    await pills.getByRole("button", { name: "Joining" }).click();
    await expect(pills.getByRole("button", { name: "Joining" })).toHaveAttribute("aria-current", "step");
    await audit(phone, "community-390-joining");
    await phone.getByRole("button", { name: "More actions" }).click();
    await expect(phone.getByRole("menuitem", { name: "Points" })).toBeVisible();
    await expect(phone.getByRole("menuitem", { name: "Moderation" })).toBeVisible();
    await phone.screenshot({ path: `${dir}/community-390-more.png` });
    await phone.keyboard.press("Escape");
    await phone.setViewportSize({ width: 360, height: 844 });
    await pills.getByRole("button", { name: "People" }).click();
    await audit(phone, "community-360-people");
    await phone.context().close();

    // Desktop at 1440: the editors keep their header buttons, step list and breadcrumb; Communities keeps its table; the lesson cards stay cards.
    await page.goto(`${root}/products/${course.id}?step=content`);
    await expect(page.locator("[data-editor-phone-steps]")).toBeHidden();
    await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
    await expect(page.locator("[data-lesson-row]")).toHaveCount(0);
    await expect(page.locator("[data-lesson]")).toHaveCount(2);
    await audit(page, "editor-1440", false);
    await page.goto(`${root}/communities`);
    await expect(page.locator("[data-community-rows]")).toBeHidden();
    await expect(page.getByRole("table")).toBeVisible();
    await audit(page, "communities-1440", false);
    await page.goto(`${root}/communities/${circle}/edit`);
    await expect(page.locator("main [data-slot=breadcrumb]").or(page.locator("[data-editor-hosted]")).first()).toBeVisible();
    await expect(page.locator("[data-editor-phone-steps]")).toBeHidden();
    await audit(page, "community-1440", false);

    // A member reads their own Your access (empty here) and cannot open Analytics.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" }), member = await context.newPage();
    const memberEmail = await signIn(member, mail());
    expect((await page.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email: memberEmail, role: "member" } })).status()).toBe(200);
    await member.goto(`${root}/store/access`);
    await expect(member.getByText("Nothing here yet")).toBeVisible();
    await audit(member, "access-390-member-empty");
    await member.goto(`${root}/store/analytics`);
    await expect(member.locator("[data-store-analytics]")).toHaveCount(0);
    await context.close();
  } finally {
    await admin.end();
  }
});
