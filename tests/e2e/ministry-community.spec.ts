import { mkdir } from "node:fs/promises";
import { expect as baseExpect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { discoverAdmin } from "./helpers/discover";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";

// Communities from other ministries inside the ministry app (founder, 6 Dec 2026): from the ministry's Discover and from Communities > Joined, the
// community's own screens open in the ministry shell with its sidebar on the desktop; phones open the community's own shell as before; someone who is
// not a member of the viewing ministry gets 404. Synthetic data only, against the disposable database.
const expect = baseExpect.configure({ timeout: 20_000 });
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
const shots = process.env.MINISTRY_COMMUNITY_SHOTS ?? "test-results/ministry-community";
const axeTags = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"];
const hydrated = (page: Page) => page.waitForFunction(() => { const control = document.querySelector("main button, main a"); return !!control && Object.keys(control).some((key) => key.startsWith("__reactProps")); });

/** The in-shell view is desktop only: axe, no sideways scroll and a screenshot at 1440 in both schemes. */
async function audit(page: Page, name: string) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, scheme);
    await page.mouse.move(0, 0);
    await settleForAxe(page);
    expect((await new AxeBuilder({ page }).withTags(axeTags).analyze()).violations, `${name} ${scheme}`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${scheme} scrolls sideways`).toBe(true);
    await page.screenshot({ path: `${shots}/${name}-1440-${scheme}.png`, fullPage: true });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}

test("another ministry's community opens inside the ministry shell on the desktop, in its own shell on phones", async ({ page: viewer, browser }) => {
  test.setTimeout(600_000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [], admin = await discoverAdmin();
  viewer.on("pageerror", (error) => errors.push(error.message));
  await signIn(viewer);
  const mine = (await (await viewer.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const root = `/workspaces/${mine}`, stamp = Date.now().toString(36), slug = `hope-study-${stamp}`;

  // Another ministry with a listed community, approved for Discover.
  const hostContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" }), host = await hostContext.newPage();
  await signIn(host);
  const other = (await (await host.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Chapel", audience: "church" } })).json()).tenantId as string;
  const send = async (method: "post" | "patch", path: string, data: unknown) => {
    const response = await host.request[method](path, { headers: { origin }, data });
    expect(response.status(), `${method} ${path}`).toBeLessThan(300);
    return (await response.json()) as { id: string; version: number };
  };
  const community = await send("post", `/api/workspaces/${other}/communities`, { name: "Hope Bible Study", slug });
  const c1 = await (await host.request.get(`/api/workspaces/${other}/communities/${community.id}`)).json();
  const patched = await send("patch", `/api/workspaces/${other}/communities/${community.id}`, { version: c1.version, tagline: "Weekly study and prayer", description: "We read one book a term.",
    allowOpen: true, visibility: "listed", discoverOptIn: true, rulesList: ["Be kind."] });
  await send("post", `/api/workspaces/${other}/communities/${community.id}/publish`, { version: patched.version, published: true });
  const { items } = await (await host.request.get(`/api/workspaces/${other}/discover/listings`)).json() as { items: { type: string; id: string; version: number }[] };
  await send("patch", `/api/workspaces/${other}/discover/listings/community/${community.id}`, { version: items.find((item) => item.id === community.id)?.version ?? 0, category: "prayer", language: "en" });
  await admin.decide("community", community.id, "approve");

  // Discover: the card opens under the ministry address; the community's page and its join step sit in the ministry shell.
  const base = `${root}/discover/communities/${slug}`, joined = `${root}/communities/joined/${slug}`, sidebar = viewer.locator('[data-sidebar="sidebar"]');
  await viewer.goto(`${root}/discover?type=community`);
  await hydrated(viewer);
  const card = viewer.locator("main").getByRole("link", { name: "Hope Bible Study" }).first();
  await expect(card).toHaveAttribute("href", base);
  await card.click();
  await expect(viewer).toHaveURL(new RegExp(`${base}$`));
  await expect(viewer.getByRole("heading", { name: "Hope Bible Study", level: 1 })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Discover", exact: true })).toHaveAttribute("aria-current", "page");
  await hydrated(viewer);
  await audit(viewer, "community-page");
  // Joining from inside the shell lands on the in-shell forum.
  await viewer.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = viewer.getByRole("dialog", { name: "Join Hope Bible Study" });
  await dialog.getByLabel("I accept the community rules").check();
  await dialog.getByLabel("I confirm I am 18 or older").check();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(viewer).toHaveURL(new RegExp(`${joined}/forum$`));
  const pills = viewer.getByRole("navigation", { name: "Community" });
  await expect(pills.getByRole("link", { name: "Forum" })).toHaveAttribute("aria-current", "page");
  await expect(sidebar).toBeVisible();
  // Once joined it is one of your communities: only that entry is marked, and the shell's bell is the only bell.
  await expect(sidebar.getByRole("link", { name: "Communities", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(sidebar.locator('a[aria-current="page"]').filter({ hasText: /^Discover$/ })).toHaveCount(0);
  await expect(viewer.locator("[data-community-embed-header] [data-community-updates]")).toHaveText("Community updates");
  // The pill bar is only as wide as its pills (founder feedback, 10 Dec 2026): it ends just after the last one.
  const bar = (await pills.boundingBox())!, last = (await pills.getByRole("link").last().boundingBox())!;
  expect(bar.x + bar.width - (last.x + last.width), "space after the last pill").toBeLessThan(12);
  expect(bar.width).toBeLessThan((await viewer.locator("[data-community-embed-header]").boundingBox())!.width - 100);
  await expect(viewer.locator("[data-community-bar]")).toHaveCount(0);
  await hydrated(viewer);
  await viewer.screenshot({ path: `${shots}/pills-fit-1440-light.png` });
  // The composer card keeps Photo and Attach, without the separate photo icon beside the prompt (founder, 10 Dec 2026).
  await expect(viewer.getByRole("button", { name: "Add a photo", exact: true })).toHaveCount(0);
  await expect(viewer.getByRole("group", { name: "Add to your post" }).getByRole("button")).toHaveText(["Photo", "Attach"]);
  await viewer.getByRole("button", { name: "What's on your mind?", exact: true }).scrollIntoViewIfNeeded();
  await viewer.getByRole("button", { name: "What's on your mind?", exact: true }).locator("xpath=ancestor::*[@data-slot='card'][1]").screenshot({ path: `${shots}/composer-1440-light.png` });
  await audit(viewer, "community-forum");
  // A member opening the community's Discover address goes to its forum under Communities; the section pills stay in the shell.
  await viewer.goto(base);
  await expect(viewer).toHaveURL(new RegExp(`${joined}/forum$`));
  await hydrated(viewer);
  await pills.getByRole("link", { name: "Members" }).click();
  await expect(viewer).toHaveURL(new RegExp(`${joined}/members$`));
  await expect(pills.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");
  await expect(sidebar).toBeVisible();
  await hydrated(viewer);
  await audit(viewer, "community-members");
  await pills.getByRole("link", { name: "About" }).click();
  await expect(viewer).toHaveURL(new RegExp(`${joined}/about$`));
  // An address that is not one of the community's screens answers 404.
  expect((await viewer.goto(`${base}/nothing-here`))?.status()).toBe(404);

  // Communities > Joined: Open stays in the ministry shell, with Communities current in the sidebar.
  await viewer.goto(`${root}/communities?view=joined`);
  const open = viewer.getByRole("table", { name: "Joined communities" }).getByRole("link", { name: "Open Hope Bible Study" });
  await expect(open).toHaveAttribute("href", `${root}/communities/joined/${slug}/forum`);
  await hydrated(viewer);
  await open.click();
  await expect(viewer).toHaveURL(new RegExp(`${root}/communities/joined/${slug}/forum$`));
  await expect(viewer.getByRole("navigation", { name: "Community" }).getByRole("link", { name: "Forum" })).toHaveAttribute("aria-current", "page");
  await expect(sidebar.getByRole("link", { name: "Communities", exact: true })).toHaveAttribute("aria-current", "page");
  await hydrated(viewer);
  await audit(viewer, "community-joined-forum");
  // Chat leaves for the community's own full-screen shell; its home button still comes back to Joined, not the free app (14 Dec).
  await viewer.getByRole("navigation", { name: "Community" }).getByRole("link", { name: "Chat", exact: true }).click();
  await viewer.waitForURL((url) => url.pathname === `/communities/${slug}/chat`);
  await expect(viewer.getByRole("link", { name: "Back to your ministry", exact: true })).toHaveAttribute("href", `${root}/communities?view=joined`);

  // Phones are unchanged: the ministry address opens the community's own shell (its bottom bar), from Discover and from Joined.
  // Leave the embedded page first: narrowing it would forward it too, and that forward races the goto below (net::ERR_ABORTED).
  await viewer.goto("about:blank");
  await viewer.setViewportSize({ width: 390, height: 844 });
  // The page forwards a phone while it loads; the forward can abort goto's own navigation, so wait for the new address alongside it.
  await Promise.all([
    viewer.waitForURL((url) => url.pathname === `/communities/${slug}/forum`),
    viewer.goto(`${base}/forum`, { waitUntil: "commit" }).catch((error) => { if (!/ERR_ABORTED/.test(String(error))) throw error; }),
  ]);
  await expect(viewer.locator("[data-community-phone-bar]")).toBeVisible();
  // 14 Dec: the community's back button returns to the ministry, not to the free app (a member's address is under Communities).
  const back = (name: string) => viewer.locator("[data-community-phone-header]").getByRole("link", { name, exact: true });
  await expect(back("Back to your ministry")).toHaveAttribute("href", `${root}/communities?view=joined`);
  await viewer.screenshot({ path: `${shots}/community-forum-phone-390-light.png`, fullPage: true });
  // The page forwards a phone while it loads; the forward can abort goto's own navigation, so wait for the new address alongside it.
  await Promise.all([
    viewer.waitForURL((url) => url.pathname === `/communities/${slug}/members`),
    viewer.goto(`${root}/communities/joined/${slug}/members`, { waitUntil: "commit" }).catch((error) => { if (!/ERR_ABORTED/.test(String(error))) throw error; }),
  ]);
  await expect(back("Back to your ministry")).toHaveAttribute("href", `${root}/communities?view=joined`);
  // Communities > Joined on a phone opens the community's own address straight away, and back returns to Joined.
  await viewer.goto(`${root}/communities?view=joined`);
  await hydrated(viewer);
  await viewer.getByRole("link", { name: "Open Hope Bible Study" }).click();
  await viewer.waitForURL((url) => url.pathname === `/communities/${slug}/forum`);
  await back("Back to your ministry").click();
  await viewer.waitForURL((url) => url.pathname === `${root}/communities` && url.searchParams.get("view") === "joined");
  // Once in the free app, its communities go back to My communities again.
  await viewer.goto("/account/communities");
  await hydrated(viewer);
  await viewer.goto(`/communities/${slug}/forum`);
  await expect(back("My communities")).toHaveAttribute("href", "/account/communities");
  await viewer.setViewportSize({ width: 1440, height: 900 });

  // Someone who is not a member of the viewing ministry gets 404 (the host is a member of the community, not of this ministry).
  for (const path of [base, `${base}/forum`, `${root}/communities/joined/${slug}/forum`]) expect((await host.goto(path))?.status(), path).toBe(404);

  expect(errors).toEqual([]);
  await hostContext.close();
  await admin.end();
});
