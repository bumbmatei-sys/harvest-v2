import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Ministry Discover (founder, 6 Dec 2026): on the desktop the sidebar's Discover opens the free app's browse page inside the ministry for every member;
// Your listings is an owner and admin view; courses and products open under the ministry address with the sidebar kept; Products and Courses get
// Created | Purchased and Communities Created | Joined. Phones keep their menus. Synthetic data only, against the disposable database.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1280, height: 900 } });
const shots = process.env.MINISTRY_DISCOVER_SHOTS ?? "docs/screenshots/ministry-discover";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const lesson = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Lesson" }] }] };
const hydrated = (page: Page) => page.waitForFunction(() => { const control = document.querySelector("main button, main input, main a"); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });

/** axe and no sideways scroll at 1280 and 390 in both schemes, 44px targets in the page body on the phone, and screenshots of each. */
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    for (const [width, height] of [[1280, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.mouse.move(0, 0);
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${width} ${scheme}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width} ${scheme} scrolls sideways`).toBe(true);
      if (width < 1024) {
        // The shared measure (as on public Discover): a stretched title link counts its whole card or row.
        const small = await smallTouchTargets(page, { scope: "main" });
        expect(small, `${name} ${width} ${scheme} small targets`).toEqual([]);
      }
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, fullPage: true });
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
  await page.setViewportSize({ width: 1280, height: 900 });
}

test("ministry Discover for every member, Your listings for owners, items under the ministry address, Purchased and Joined", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [], admin = await discoverAdmin();
  owner.on("pageerror", (error) => errors.push(error.message));
  const ownerEmail = await signIn(owner);
  const tenant = (await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const stamp = Date.now().toString(36), root = `/workspaces/${tenant}`;
  const send = async (method: "post" | "put" | "patch", path: string, data: unknown) => {
    const response = await owner.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };
  const list = async (type: "community" | "course" | "product", id: string) => {
    // Publishing already made the Discover record; the version comes from the owner's listings.
    const { items } = await (await owner.request.get(`/api/workspaces/${tenant}/discover/listings`)).json() as { items: { type: string; id: string; version: number }[] };
    const version = items.find((item) => item.type === type && item.id === id)?.version ?? 0;
    const metadata = await send("patch", `/api/workspaces/${tenant}/discover/listings/${type}/${id}`, { version, category: "prayer", language: "en" }) as unknown as { listing: { version: number } };
    // A community's opt-in is its own setting (discoverOptIn above); a course or product opts in here.
    if (type !== "community") await send("patch", `/api/workspaces/${tenant}/discover/listings/${type}/${id}`, { version: metadata.listing.version, optIn: true });
    await admin.decide(type, id, "approve");
  };

  // Seed: a listed community, a course and a download, all approved for Discover. A download needs a ready private file (seeded on the privileged connection).
  const communitySlug = `grace-study-${stamp}`, courseSlug = `prayer-${stamp}`, productSlug = `guide-${stamp}`;
  const community = await send("post", `/api/workspaces/${tenant}/communities`, { name: "Grace Bible Study", slug: communitySlug });
  const c1 = await (await owner.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json();
  const patched = await send("patch", `/api/workspaces/${tenant}/communities/${community.id}`, { version: c1.version, tagline: "Weekly study and prayer", description: "We read through one book a term.",
    allowOpen: true, visibility: "listed", discoverOptIn: true, rulesList: ["Be kind."] });
  await send("post", `/api/workspaces/${tenant}/communities/${community.id}/publish`, { version: patched.version, published: true });
  const course = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "course", slug: courseSlug, title: "Foundations of Prayer", summary: "Six weeks on how to pray.", visibility: "listed",
    lessons: [{ title: "One", body: lesson, published: true }] });
  await send("put", `/api/workspaces/${tenant}/catalog/${course.id}/state`, { version: course.version, state: "published" });
  const [{ id: ownerId }] = await admin.q<{ id: string }>("select id from users where email = $1", [ownerEmail]);
  const file = randomUUID();
  await admin.q("insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,$4,'prayer-guide.pdf','application/pdf',8,repeat('a',64),'ready')",
    [file, tenant, ownerId, `workspaces/${tenant}/files/${file}`]);
  const product = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "download", slug: productSlug, title: "Prayer Guide", summary: "A printable guide.", visibility: "listed", fileIds: [file] });
  await send("put", `/api/workspaces/${tenant}/catalog/${product.id}/state`, { version: product.version, state: "published" });
  // A second course the member has not started: the page offers it with one button.
  const unstarted = await send("post", `/api/workspaces/${tenant}/catalog`, { kind: "course", slug: `rest-${stamp}`, title: "Learning to Rest", summary: "Two weeks on the Sabbath.", visibility: "listed",
    lessons: [{ title: "One", body: lesson, published: true }] });
  await send("put", `/api/workspaces/${tenant}/catalog/${unstarted.id}/state`, { version: unstarted.version, state: "published" });
  await list("course", course.id);
  await list("product", product.id);
  await list("community", community.id);

  // A plain member of the ministry: enrolled in the course, got the guide, joined the community.
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" }), member = await context.newPage();
  member.on("pageerror", (error) => errors.push(error.message));
  const memberEmail = await signIn(member);
  const [{ rules_version: rulesVersion }] = await admin.q<{ rules_version: number }>("select rules_version from communities where id = $1", [community.id]);
  await admin.q("insert into workspace_members (tenant_id, user_id, role_id) select $1, id, 'member' from users where email = $2", [tenant, memberEmail]);
  for (const slug of [courseSlug, productSlug]) expect((await member.request.post(`/api/catalog/${slug}/enrolment`, { headers: { origin } })).status()).toBe(200);
  expect(await (await member.request.post(`/api/communities/${communitySlug}/join`, { headers: { origin }, data: { rulesVersion, adult: true } })).json()).toMatchObject({ outcome: "joined" });

  // Member, desktop: the sidebar's Discover is the browse page; no Your listings view.
  await member.goto(`${root}/home`);
  const sidebarDiscover = member.locator('[data-sidebar="sidebar"]').getByRole("link", { name: "Discover", exact: true });
  await expect(sidebarDiscover).toHaveAttribute("href", `${root}/discover`);
  await sidebarDiscover.click();
  await expect(member).toHaveURL(new RegExp(`${root}/discover$`));
  await expect(member.getByRole("heading", { name: "Discover", level: 1 })).toBeVisible();
  await expect(member.getByRole("navigation", { name: "Discover views" })).toHaveCount(0);
  await expect(member.getByRole("heading", { name: "Foundations of Prayer", level: 3 }).first()).toBeVisible();
  await expect(member.getByRole("heading", { name: "Grace Bible Study", level: 3 }).first()).toBeVisible();
  await hydrated(member);
  await audit(member, "member-discover");
  // The listings page itself still answers no access to a member.
  await member.goto(`${root}/discover/manage`);
  await expect(member.getByRole("table", { name: "Your listings" })).toHaveCount(0);

  // A course and a community open under the ministry address and the sidebar stays (communities: tests/e2e/ministry-community.spec.ts).
  await member.goto(`${root}/discover?type=course`);
  const courseLink = member.locator("main").getByRole("link", { name: "Foundations of Prayer" }).first();
  await expect(courseLink).toHaveAttribute("href", `${root}/discover/courses/${courseSlug}`);
  await member.goto(`${root}/discover?type=community`);
  await expect(member.locator("main").getByRole("link", { name: "Grace Bible Study" }).first()).toHaveAttribute("href", `${root}/discover/communities/${communitySlug}`);
  await member.goto(`${root}/discover?type=course`);
  await hydrated(member);
  await member.locator("main").getByRole("link", { name: "Foundations of Prayer" }).first().click();
  await expect(member).toHaveURL(new RegExp(`${root}/discover/courses/${courseSlug}$`));
  await expect(member.getByRole("heading", { name: "Foundations of Prayer", level: 1 })).toBeVisible();
  await expect(member.locator('[data-sidebar="sidebar"]').getByRole("link", { name: "Discover", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(member.locator("[data-catalog-ministry]")).toBeVisible();
  // The same course page as the public address, with one main button: this member has the course, so it goes on with it.
  await expect(member.locator("[data-landing-hero]")).toHaveCount(0);
  await expect(member.getByRole("link", { name: "Continue" }).locator("visible=true")).toHaveCount(1);
  await expect(member.getByRole("link", { name: "Get it now" }).or(member.getByRole("button", { name: "Start for free" })).locator("visible=true")).toHaveCount(0);
  await audit(member, "member-course-page");
  // A course not yet started: one "Start for free", on a computer and on a phone, where nothing lies over it.
  for (const [width, height] of [[1280, 900], [390, 844]] as const) {
    await member.setViewportSize({ width, height });
    await member.goto(`${root}/discover/courses/rest-${stamp}`);
    await hydrated(member);
    const start = member.getByRole("button", { name: "Start for free" }).locator("visible=true");
    await expect(start).toHaveCount(1);
    await start.click({ trial: true });
    if (width < 1024) {
      // One bar, the page's own: nothing above the cover, one way back, and a way back still after scrolling to the end.
      await expect(member.locator("[data-shell-header]")).toBeHidden();
      const back = member.locator("[data-testid=phone-detail-back]").locator("visible=true");
      await expect(back).toHaveCount(1);
      expect((await member.locator("[data-course-page] > div").first().boundingBox())!.y).toBeLessThanOrEqual(0.5);
      expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(48);
      // The course says its name and whose it is (a clipped title still counts as visible, so its width is checked).
      for (const line of [member.getByRole("heading", { level: 1, name: "Learning to Rest" }), member.locator("[data-course-by]")]) expect((await line.boundingBox())!.width).toBeGreaterThan(100);
      await member.screenshot({ path: `docs/screenshots/ministry-discover/member-course-start-phone.png` });
      // A short screen, scrolled to the end, whatever scrolls (the ministry app scrolls its own box, not the window).
      await member.setViewportSize({ width, height: 500 });
      const moved = await member.locator("[data-course-page]").evaluate((page) => {
        for (let box = page.parentElement; box; box = box.parentElement) box.scrollTop = box.scrollHeight;
        window.scrollTo(0, document.body.scrollHeight);
        return -page.getBoundingClientRect().top;
      });
      expect(moved).toBeGreaterThan(232);
      await expect(back.locator("nth=0")).toBeInViewport();
      await member.screenshot({ path: `docs/screenshots/ministry-discover/member-course-scrolled-phone.png` });
      await member.setViewportSize({ width, height });
    }
    await expect(member.getByRole("link", { name: "Get it now" }).locator("visible=true")).toHaveCount(0);
    await audit(member, `member-course-start-${width}`);
  }
  await member.setViewportSize({ width: 1280, height: 900 });
  await member.goto(`${root}/discover/products/${productSlug}`);
  await expect(member.getByRole("heading", { name: "Prayer Guide", level: 1 })).toBeVisible();
  await expect(member.getByRole("list", { name: "Files" }).getByText("Prayer Guide", { exact: true })).toBeVisible();
  await member.setViewportSize({ width: 390, height: 844 });
  await expect(member.locator("[data-shell-header]")).toBeHidden();
  await expect(member.locator("[data-testid=phone-detail-back]").locator("visible=true")).toHaveCount(1);
  await member.screenshot({ path: `docs/screenshots/ministry-discover/member-product-phone.png` });
  await member.setViewportSize({ width: 1280, height: 900 });
  // The wrong type redirects to the right address under the ministry.
  await member.goto(`${root}/discover/products/${courseSlug}`);
  await expect(member).toHaveURL(new RegExp(`${root}/discover/courses/${courseSlug}$`));

  // Purchased: Courses lists the course; Products lists the course and the guide, which opens under the ministry address.
  await member.goto(`${root}/courses`);
  // Created | Purchased sit in the page header's menu on a computer.
  const menu = member.locator("[data-store-menu]").getByRole("button", { name: "Products" });
  await menu.click();
  await expect(member.getByRole("menuitem", { name: "Created" })).toHaveAttribute("aria-current", "page");
  await member.getByRole("menuitem", { name: "Purchased" }).click();
  await expect(member).toHaveURL(new RegExp(`${root}/courses\\?view=purchased$`));
  await expect(member.locator('[data-slot="my-courses"]')).toContainText("Foundations of Prayer");
  await expect(member.locator('[data-slot="my-purchases"]')).toHaveCount(0);
  await member.goto(`${root}/products?view=purchased`);
  await member.locator("[data-store-menu]").getByRole("button", { name: "Products" }).click();
  await expect(member.getByRole("menuitem", { name: "Purchased" })).toHaveAttribute("aria-current", "page");
  await member.keyboard.press("Escape");
  // Products: cards, two to a row (founder edit).
  const purchases = member.locator('[data-slot="my-purchases"]');
  await expect(purchases.locator('[data-slot="listing-card"]')).toHaveCount(2);
  await expect(purchases).toContainText("Foundations of Prayer");
  await expect(purchases).toContainText("Prayer Guide");
  const [first, second] = await purchases.locator('[data-slot="listing-card"]').evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().top));
  expect(Math.abs(first - second)).toBeLessThan(2);
  await expect(purchases.getByRole("link", { name: "Open Prayer Guide" })).toHaveAttribute("href", `${root}/discover/products/${productSlug}`);
  await hydrated(member);
  await audit(member, "member-products-purchased");

  // Joined: the community, with the member's role, opening inside the ministry shell on the desktop.
  await member.goto(`${root}/communities`);
  await member.getByRole("navigation", { name: "Show" }).getByRole("link", { name: "Joined" }).click();
  await expect(member).toHaveURL(new RegExp(`${root}/communities\\?view=joined$`));
  const joined = member.getByRole("table", { name: "Joined communities" });
  await expect(joined.getByRole("row", { name: /Grace Bible Study/ })).toContainText("Member");
  await expect(joined.getByRole("link", { name: "Open Grace Bible Study" })).toHaveAttribute("href", `${root}/communities/joined/${communitySlug}/forum`);
  await hydrated(member);
  await audit(member, "member-communities-joined");

  // Phones are unchanged: the views stay hidden and the phone menu keeps no Discover row for a member.
  await member.setViewportSize({ width: 390, height: 844 });
  await member.goto(`${root}/products`);
  await expect(member.getByRole("navigation", { name: "Show" })).toBeHidden();
  await member.setViewportSize({ width: 1280, height: 900 });

  // Owner: Browse | Your listings; Your listings is the existing listings page.
  await owner.goto(`${root}/discover`);
  const views = owner.getByRole("navigation", { name: "Discover views" });
  // The pill sits on the title's row (founder edit).
  const heading = (await owner.getByRole("heading", { name: "Discover", level: 1 }).boundingBox())!, pill = (await views.boundingBox())!;
  expect(Math.abs((heading.y + heading.height / 2) - (pill.y + pill.height / 2))).toBeLessThan(12);
  expect(pill.x).toBeGreaterThan(heading.x + heading.width);
  await expect(views.getByRole("link", { name: "Browse" })).toHaveAttribute("aria-current", "page");
  await hydrated(owner);
  await audit(owner, "owner-discover");
  await views.getByRole("link", { name: "Your listings" }).click();
  await expect(owner).toHaveURL(new RegExp(`${root}/discover/manage$`));
  await expect(owner.getByRole("table", { name: "Your listings" }).getByRole("row", { name: /Foundations of Prayer/ })).toBeVisible();
  await expect(owner.getByRole("navigation", { name: "Discover views" }).getByRole("link", { name: "Your listings" })).toHaveAttribute("aria-current", "page");
  await hydrated(owner);
  await audit(owner, "owner-listings");
  // Nothing bought yet: the empty state points to the ministry's Discover.
  await owner.goto(`${root}/products?view=purchased`);
  await expect(owner.getByRole("heading", { name: "Nothing purchased yet" })).toBeVisible();
  await expect(owner.getByRole("link", { name: "Explore Discover" })).toHaveAttribute("href", `${root}/discover`);
  await owner.goto(`${root}/communities?view=joined`);
  // The owner who made the community is its owner member, so it is listed with that role.
  await expect(owner.getByRole("table", { name: "Joined communities" }).getByRole("row", { name: /Grace Bible Study/ })).toContainText("Owner");

  expect(errors).toEqual([]);
  await context.close();
  await admin.end();
});
