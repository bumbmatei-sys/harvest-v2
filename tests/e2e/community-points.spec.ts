import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { expect as check, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { addMember } from "./helpers/follow-up";

// C19: points, levels, leaderboard, challenges and the activity heat map, on desktop (1280) and phone (390), light and dark.
test.use({ actionTimeout: 20_000, reducedMotion: "reduce" });
const expect = check.configure({ timeout: 35_000 });
const shots = process.env.HARVEST_SHOTS_DIR;
const headers = { origin };

async function person(page: Page, name: string) {
  await signIn(page);
  expect((await page.request.put("/api/account/profile", { headers, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
}
async function join(page: Page, slug: string) {
  await page.goto(`/communities/${slug}`);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Join / });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page.getByRole("link", { name: "Members", exact: true })).toBeVisible();
}
async function audit(page: Page) {
  await settleForAxe(page);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
// Light and dark at desktop and phone width: axe and overflow at each, a screenshot when a directory is given.
// Phone tap targets: every visible link, button, radio and search box in the page content is at least 44px tall (a search box counts by its whole field and a switch by its labelled row; the heat map grid is excluded: one
// tab stop with arrow keys, recorded as an exception in #439).
async function targets(page: Page) {
  const small = await page.locator("main").evaluate((root) => [...root.querySelectorAll("a, button, [role=radio], input[type=search]")]
    .filter((node) => !node.closest("[data-testid=activity-heatmap]") && (node as HTMLElement).offsetParent !== null && !node.closest("[aria-hidden=true]"))
    .map((node) => ({ name: (node.getAttribute("aria-label") ?? node.textContent ?? "").trim(), height: Math.round((node.closest("[data-slot=input-group]") ?? (node.getAttribute("role") === "switch" ? node.closest("[data-testid=leaderboard-visibility] > div") : null) ?? node).getBoundingClientRect().height) }))
    .filter((target) => target.height > 0 && target.height < 44));
  expect(small).toEqual([]);
}
async function scene(page: Page, name: string, phoneTargets = false) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.evaluate(mode => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
    for (const [kind, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await audit(page);
      if (phoneTargets && kind === "phone") await targets(page);
      // Desktop: the whole page. Phone: the first screen, then the end of the page (a full-page capture would paint the fixed bottom bar mid-page).
      if (shots && kind === "desktop") await page.screenshot({ path: `${shots}/${name}-${kind}-${scheme}.png`, animations: "disabled", fullPage: true });
      if (shots && kind === "phone") {
        await page.evaluate(() => scrollTo(0, 0));
        await page.screenshot({ path: `${shots}/${name}-${kind}-${scheme}.png`, animations: "disabled" });
        if (await page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 4)) {
          await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
          await page.screenshot({ path: `${shots}/${name}-${kind}-${scheme}-end.png`, animations: "disabled" });
          await page.evaluate(() => scrollTo(0, 0));
        }
      }
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
}
const doc = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

test("points and challenges: switch on, level, leaderboard, challenges, join and progress, heat map, roles", async ({ page: owner, browser }) => {
  test.setTimeout(900_000);
  if (shots) mkdirSync(shots, { recursive: true });
  const errors: string[] = [];
  owner.on("pageerror", error => errors.push(error.message));
  await owner.setViewportSize({ width: 1280, height: 900 });
  await person(owner, "Pastor Daniel Brooks");
  const tenant = (await (await owner.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `points-${randomUUID().slice(0, 8)}`, endpoint = `/api/workspaces/${tenant}/communities`;
  const community = await (await owner.request.post(endpoint, { headers, data: { name: "Bible Study", slug } })).json();
  const settings = await (await owner.request.patch(`${endpoint}/${community.id}`, { headers, data: { version: community.version, visibility: "listed", allowOpen: true } })).json();
  expect((await owner.request.post(`${endpoint}/${community.id}/publish`, { headers, data: { version: settings.version, published: true } })).ok()).toBe(true);
  const categories = (await (await owner.request.get(`${endpoint}/${community.id}/categories`)).json()) as { id: string }[];
  const points = `${endpoint}/${community.id}/points`, hostPage = `/workspaces/${tenant}/communities/${community.id}/points`;

  const ruthContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  const samContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  try {
    const ruth = await ruthContext.newPage(), sam = await samContext.newPage();
    for (const page of [ruth, sam]) page.on("pageerror", error => errors.push(error.message));
    await person(ruth, "Ruth Adams");
    await person(sam, "Samuel Cole");
    await join(ruth, slug);
    await join(sam, slug);

    // Points are off by default: no tab for members, a plain notice at the address, and a switch for the owner.
    await expect(ruth.getByRole("link", { name: "Points", exact: true })).toHaveCount(0);
    await ruth.goto(`/communities/${slug}/points`);
    await expect(ruth.getByText("Points are not turned on in this community").filter({ visible: true })).toBeVisible();
    expect((await ruth.request.get(`${points}?view=summary`)).status()).toBe(404);
    await owner.goto(hostPage);
    await expect(owner.getByRole("heading", { name: "Points", level: 1 })).toBeVisible();
    await expect(owner.getByText("Points are off", { exact: true }).filter({ visible: true })).toBeVisible();
    await scene(owner, "off-host");
    await owner.getByRole("button", { name: "Turn on points" }).click();
    const form = owner.getByRole("dialog", { name: "Points settings" });
    await form.getByRole("switch", { name: "Points on" }).click();
    await form.getByLabel("Points needed for each level").fill("10, 5");
    await expect(form.getByRole("button", { name: "Save" })).toBeDisabled();
    await form.getByLabel("Points needed for each level").fill("10, 20, 40");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form).toBeHidden();
    await expect(owner.getByRole("heading", { name: "Community activity" })).toBeVisible();

    // Activity: Samuel posts (5 points), Ruth replies (2 points).
    const post = await sam.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: categories[0].id, title: "Thursday study notes", body: doc("Bring your Bibles."),
      videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } });
    expect(post.ok()).toBe(true);
    expect((await ruth.request.post(`/api/communities/${slug}/posts/${(await post.json()).id}/comments`, { headers, data: { body: "I will be there." } })).ok()).toBe(true);
    const day = (hours: number, days: number) => new Date(Date.now() + hours * 3_600_000 + days * 86_400_000).toISOString();
    const first = await (await owner.request.post(points, { headers, data: { action: "create", input: { title: "Write a post", goal: "post", target: 1, startsAt: day(-1, 0), endsAt: day(0, 7) } } })).json();
    expect((await owner.request.post(points, { headers, data: { action: "create", input: { title: "Early bird", goal: "reply", target: 3, startsAt: day(0, 2), endsAt: day(0, 9) } } })).ok()).toBe(true);
    expect((await owner.request.post(points, { headers, data: { action: "create", input: { title: "Last month", goal: "post", target: 2, startsAt: day(0, -20), endsAt: day(0, -10) } } })).ok()).toBe(true);

    // Member: level card, leaderboard with names, no host controls.
    await ruth.goto(`/communities/${slug}/members`);
    await expect(ruth.getByRole("link", { name: "Points", exact: true })).toBeVisible();
    await ruth.getByRole("link", { name: "Points", exact: true }).click();
    await expect(ruth.getByRole("heading", { name: "Points", level: 2 })).toBeVisible();
    const level = ruth.getByTestId("points-level-card");
    // profile-block14: badge, three figures, points per action and the ladder from the thresholds (10, 20, 40).
    await expect(level.getByText("Level 1", { exact: true }).first()).toBeVisible();
    await expect(level.locator("[data-stat=points] dd")).toHaveText("2");
    await expect(level.locator("[data-stat=level] dd")).toHaveText("1");
    await expect(level.locator("[data-stat=next] dd")).toHaveText("8");
    await expect(level.getByTestId("level-ladder").locator("li")).toHaveCount(4);
    // Event points show empty until hosts have an attendance screen (founder, 5 Dec 2026); the other actions show the configured points.
    await expect(level.locator("[data-earn=post] dd").first()).toHaveText("5");
    await expect(level.locator("[data-earn=event] dd").first()).toHaveText("—");
    await expect(level.locator("li[data-state=next]")).toContainText("Level 2");
    await expect(level.locator("li[data-state=locked]")).toHaveCount(2);
    await expect(level.getByRole("progressbar", { name: "8 points to level 2" })).toBeVisible();
    await expect(ruth.getByRole("heading", { name: "Community activity" })).toHaveCount(0);
    // list-block6: ranked rows with the period toggle in the card header; the leader's bar is full.
    const board = ruth.getByTestId("points-leaderboard");
    await expect(board.getByRole("link", { name: "View profile of Samuel Cole" })).toBeVisible();
    await expect(board.getByText("You", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(board.locator("li").first()).toContainText("Samuel Cole");
    await expect(board.getByRole("progressbar", { name: "Samuel Cole: 5 points" })).toHaveAttribute("aria-valuenow", "100");
    await expect(board.getByRole("progressbar", { name: "Ruth Adams: 2 points" })).toHaveAttribute("aria-valuenow", "40");
    await expect(board.getByRole("radio", { name: "All time" })).toHaveAttribute("aria-checked", "true");
    await expect(ruth.getByRole("table")).toHaveCount(0);
    expect((await ruth.request.get(`${points}?view=days&scope=community`)).status()).toBe(404);
    await scene(ruth, "points-member", true);
    // Another period keeps the same people (all activity is recent).
    await board.getByRole("radio", { name: "7 days" }).click();
    await expect(ruth).toHaveURL(/period=7/);
    await expect(board.getByRole("radio", { name: "7 days" })).toHaveAttribute("aria-checked", "true");
    await expect(board.getByText("Samuel Cole").filter({ visible: true })).toBeVisible();
    await scene(ruth, "leaderboard-7-days", true);

    // Phone, as drawn: Overview (level ring, how you earn), Leaderboard and Challenges. The ring card opens the community's levels.
    await ruth.goto(`/communities/${slug}/points`);
    await ruth.setViewportSize({ width: 390, height: 844 });
    const overview = ruth.locator("[data-points-overview]");
    await expect(overview.locator("[data-stat=level]")).toContainText("1");
    await expect(overview.locator("[data-stat=points]")).toHaveText("2 points");
    await expect(overview.locator("[data-stat=next]")).toHaveText("8 more to level 2");
    await expect(overview.locator("[data-earn=post]")).toContainText("5 points");
    await expect(overview.locator("[data-earn=event]")).toContainText("—");
    await expect(level).toBeHidden();
    await expect(board).toBeHidden();
    await overview.getByRole("button", { name: "How points work" }).click();
    const how = ruth.getByRole("dialog", { name: "How points work" });
    await expect(how.getByTestId("level-ladder-phone").locator("li")).toHaveCount(4);
    for (const scheme of ["light", "dark"] as const) {
      await ruth.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await ruth.evaluate(mode => { document.documentElement.dataset.theme = mode; document.documentElement.classList.toggle("dark", mode === "dark"); }, scheme);
      await audit(ruth);
      if (shots) await ruth.screenshot({ path: `${shots}/how-points-work-phone-${scheme}.png`, animations: "disabled" });
    }
    await how.getByRole("button", { name: "Back" }).click();
    await expect(how).toBeHidden();
    await ruth.getByRole("link", { name: "Leaderboard", exact: true }).click();
    await expect(board.getByRole("link", { name: "View profile of Samuel Cole" })).toBeVisible();
    await expect(board.getByRole("radio", { name: "All time" })).toBeHidden();
    const listed = ruth.getByRole("switch", { name: "Show me in this list" });
    await expect(listed).toBeChecked();
    expect((await ruth.getByTestId("leaderboard-visibility").filter({ visible: true }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await ruth.setViewportSize({ width: 1280, height: 900 });

    // Leaderboard opt-out (0198, founder decision 5 Dec 2026): Ruth hides herself and drops out of Samuel's view, then comes back.
    await ruth.goto(`/communities/${slug}/points`);
    const optOut = level.getByRole("switch", { name: "Show me on the leaderboard" });
    await expect(optOut).toBeChecked();
    await optOut.click();
    await expect(optOut).not.toBeChecked();
    await expect(board.getByText("Ruth Adams")).toHaveCount(0);
    await sam.goto(`/communities/${slug}/points`);
    const samBoard = sam.getByTestId("points-leaderboard");
    await expect(samBoard.getByText("Samuel Cole").filter({ visible: true })).toBeVisible();
    await expect(samBoard.getByText("Ruth Adams")).toHaveCount(0);
    await optOut.click();
    await expect(optOut).toBeChecked();
    await expect(board.getByText("Ruth Adams").filter({ visible: true })).toBeVisible();
    await sam.reload();
    await expect(samBoard.getByText("Ruth Adams").filter({ visible: true })).toBeVisible();
    // A host hides Samuel: his switch is off and disabled with one line, and he cannot undo it through the API either.
    const samUser = decodeURIComponent((await samBoard.getByRole("link", { name: "View profile of Samuel Cole" }).getAttribute("href"))!.split("/").pop()!);
    expect((await owner.request.post(points, { headers, data: { action: "hide", input: { userId: samUser, hidden: true } } })).ok()).toBe(true);
    await sam.reload();
    const samSwitch = sam.getByTestId("points-level-card").getByRole("switch", { name: /Show me on the leaderboard/ });
    await expect(samSwitch).not.toBeChecked();
    await expect(samSwitch).toBeDisabled();
    await expect(sam.getByTestId("points-level-card").getByText("Hidden by a host").filter({ visible: true })).toBeVisible();
    await expect(samBoard.getByText("Samuel Cole")).toHaveCount(0);
    const blocked = await sam.request.post(points, { headers, data: { action: "set_my_leaderboard_visibility", input: { hidden: false } } });
    expect(blocked.status()).toBe(409);
    expect((await blocked.json()).details?.code).toBe("leaderboard_host_hidden");
    await scene(sam, "host-hidden-member", true);
    expect((await owner.request.post(points, { headers, data: { action: "hide", input: { userId: samUser, hidden: false } } })).ok()).toBe(true);
    await ruth.goto(`/communities/${slug}/points?tab=leaderboard&period=7`);

    // Challenges: list, filters, search, no host controls.
    await ruth.getByRole("link", { name: "Challenges", exact: true }).click();
    const list = ruth.getByTestId("challenge-list");
    await expect(list.getByText("3 challenges").filter({ visible: true })).toBeVisible();
    await expect(ruth.getByRole("button", { name: "New challenge" })).toHaveCount(0);
    await expect(ruth.getByRole("button", { name: "More" })).toHaveCount(0);
    await list.getByRole("button", { name: "Active", exact: true }).click();
    await expect(list.getByText("1 challenge", { exact: true }).filter({ visible: true })).toBeVisible();
    await list.getByRole("button", { name: "Upcoming", exact: true }).click();
    await expect(list.getByRole("link", { name: /Early bird/ })).toBeVisible();
    await list.getByRole("button", { name: "Ended", exact: true }).click();
    await expect(list.getByRole("link", { name: /Last month/ })).toBeVisible();
    await list.getByRole("button", { name: "Joined", exact: true }).click();
    await expect(list.getByText("No challenges match").filter({ visible: true })).toBeVisible();
    await list.getByRole("button", { name: "All", exact: true }).click();
    await list.getByRole("searchbox", { name: "Search challenges" }).fill("early");
    await expect(list.getByText("1 challenge", { exact: true }).filter({ visible: true })).toBeVisible();
    await list.getByRole("searchbox", { name: "Search challenges" }).fill("");
    await list.getByRole("searchbox", { name: "Search challenges" }).blur();
    // Phone: the search is the shared 38px pill inside a 44px field (globals.css data-phone-pill-search, the phone list header's rule).
    await ruth.setViewportSize({ width: 390, height: 844 });
    const pill = await list.locator("[data-phone-pill-search]").evaluate((form) => {
      const before = getComputedStyle(form, "::before"), hit = form.getBoundingClientRect().height;
      return { hit, height: hit - parseFloat(before.top) - parseFloat(before.bottom), round: parseFloat(before.borderTopLeftRadius) > 18 };
    });
    expect(pill).toEqual({ hit: 44, height: 38, round: true });
    // The filter chips and the section pills are the shared compact chip of the other phone lists: a 32px pill on a 44px tap target.
    const chips = await ruth.locator("[data-density=compact] [data-chip]").filter({ visible: true }).evaluateAll((all) => all.map((chip) => {
      const before = getComputedStyle(chip, "::before"), hit = chip.getBoundingClientRect().height;
      return { hit, height: Math.round(hit - parseFloat(before.top) - parseFloat(before.bottom)) };
    }));
    expect(chips.length).toBe(8);
    for (const chip of chips) expect(chip).toEqual({ hit: 44, height: 32 });
    await ruth.setViewportSize({ width: 1280, height: 900 });
    await scene(ruth, "challenges-member", true);

    // Detail, join and progress: only activity after joining counts, and an ended challenge cannot be joined.
    await list.getByRole("link", { name: /Write a post/ }).click();
    await expect(ruth).toHaveURL(new RegExp(`/points/challenges/${first.id}`));
    await expect(ruth.getByRole("heading", { name: "Write a post", level: 2 })).toBeVisible();
    await expect(ruth.getByText("Counts from when you join").filter({ visible: true })).toBeVisible();
    await expect(ruth.locator("[data-stat=target] dd")).toHaveText("1");
    await scene(ruth, "challenge-detail", true);
    // Phone: a full-screen detail; the community header and bottom bar are hidden, the round back button and the title stay.
    await ruth.setViewportSize({ width: 390, height: 844 });
    await expect(ruth.locator("[data-community-phone-header]")).toBeHidden();
    await expect(ruth.locator("[data-community-phone-bar]")).toBeHidden();
    await expect(ruth.getByTestId("phone-detail-back")).toBeVisible();
    await ruth.setViewportSize({ width: 1280, height: 900 });
    await expect(ruth.locator("[data-community-header]")).toBeVisible();
    await ruth.getByRole("button", { name: "Join challenge" }).click();
    await expect(ruth.getByText(/^Joined /).filter({ visible: true })).toBeVisible();
    await expect(ruth.getByText("0 of 1").filter({ visible: true })).toBeVisible();
    expect((await ruth.request.post(`/api/communities/${slug}/posts`, { headers, data: { categoryId: categories[0].id, title: "My first post", body: doc("Hello everyone."),
      videoUrl: null, coverFileId: null, attachmentIds: [], commentsOff: false, likesOff: false } })).ok()).toBe(true);
    await ruth.reload();
    await expect(ruth.getByText("1 of 1").filter({ visible: true })).toBeVisible();
    await expect(ruth.getByText("Completed", { exact: true }).first()).toBeVisible();
    await expect(ruth.getByRole("progressbar", { name: "Your progress: 1 of 1" })).toHaveAttribute("aria-valuenow", "100");
    await scene(ruth, "challenge-completed", true);
    await ruth.goto(`/communities/${slug}/points?tab=challenges`);
    await ruth.getByRole("button", { name: "Ended", exact: true }).click();
    await ruth.getByRole("link", { name: /Last month/ }).click();
    await expect(ruth.getByRole("button", { name: "Join challenge" })).toHaveCount(0);
    // Unknown, malformed or foreign ids answer the same 404.
    expect((await ruth.goto(`/communities/${slug}/points/challenges/${randomUUID()}`))?.status()).toBe(404);
    expect((await ruth.goto(`/communities/${slug}/points/challenges/not-an-id`))?.status()).toBe(404);

    // Heat map on a profile: for the member themself and the hosts only. Another member's profile draws no map and no placeholder, and the API refuses.
    await ruth.goto(`/communities/${slug}/members`);
    await ruth.getByRole("link", { name: "View profile of Samuel Cole" }).first().click();
    await expect(ruth).toHaveURL(/\/members\/[^/?]+/);
    await expect(ruth.getByText("Samuel Cole").first()).toBeVisible();
    await expect(ruth.getByTestId("activity-heatmap")).toHaveCount(0);
    await expect(ruth.getByText("Activity calendar")).toHaveCount(0);
    const samId = decodeURIComponent(new URL(ruth.url()).pathname.split("/").pop()!);
    expect((await ruth.request.get(`${points}?view=days&scope=member&userId=${encodeURIComponent(samId)}`)).status()).toBe(404);
    await ruth.goto(`/communities/${slug}/members`);
    await ruth.getByRole("link", { name: "View profile of Ruth Adams" }).click();
    const map = ruth.getByTestId("activity-heatmap");
    await expect(map.getByRole("heading", { name: "Activity" })).toBeVisible();
    await expect(map.getByText(/\d+ activit(?:y|ies) in/).filter({ visible: true })).toBeVisible();
    await expect(ruth.getByTestId("profile-level")).toContainText("Level");
    await map.getByRole("group", { name: /Activity calendar for/ }).focus();
    await expect(map.getByText(/on .*\d/).first()).toBeVisible();
    await scene(ruth, "profile-heatmap");
    // On a phone the grid keeps its width and opens scrolled to the latest months.
    await ruth.setViewportSize({ width: 390, height: 844 });
    await ruth.reload();
    const scroll = map.getByTestId("heatmap-scroll");
    await expect.poll(() => scroll.evaluate((node) => ({ wide: node.scrollWidth > node.clientWidth, atEnd: Math.abs(node.scrollWidth - node.clientWidth - node.scrollLeft) < 2 }))).toEqual({ wide: true, atEnd: true });
    if (shots) { await map.scrollIntoViewIfNeeded(); await ruth.screenshot({ path: `${shots}/profile-heatmap-phone-latest-months.png`, animations: "disabled" }); }
    await ruth.setViewportSize({ width: 1280, height: 900 });
    // A host sees any member's map.
    await owner.goto(`/communities/${slug}/members/${encodeURIComponent(samId)}`);
    await expect(owner.getByTestId("activity-heatmap").getByRole("heading", { name: "Activity" })).toBeVisible();

    // Host, in the ministry shell: the whole community per day, settings, New challenge, challenge detail, phone toolbar.
    await owner.goto(`/workspaces/${tenant}/communities`);
    await expect(owner.getByRole("link", { name: "Points", exact: true })).toBeVisible();
    await scene(owner, "communities-owner");
    await owner.goto(hostPage);
    const community_map = owner.getByTestId("activity-heatmap");
    await expect(community_map.getByRole("heading", { name: "Community activity" })).toBeVisible();
    await expect(community_map.getByText(/\d+ activit(?:y|ies) in/).filter({ visible: true })).toBeVisible();
    await expect(owner.getByTestId("points-leaderboard").getByRole("link", { name: "View profile of Samuel Cole" })).toBeVisible();
    await expect(owner.getByRole("link", { name: "Communities", exact: true }).first()).toHaveAttribute("aria-current", "page");
    await scene(owner, "points-host");
    await owner.getByRole("link", { name: "Challenges", exact: true }).click();
    await owner.getByRole("button", { name: "New challenge" }).click();
    const dialog = owner.getByRole("dialog", { name: "New challenge" });
    await dialog.getByLabel("Title").fill("Study together");
    await expect(dialog.getByLabel("Goal").locator("option")).toHaveCount(3);
    await dialog.getByLabel("Goal").selectOption("reply");
    await dialog.getByLabel("How many").fill("5");
    await dialog.getByRole("button", { name: "Create" }).click();
    await expect(dialog).toBeHidden();
    await expect(owner.getByTestId("challenge-list").getByRole("link", { name: /Study together/ })).toBeVisible();
    await expect(owner.getByTestId("challenge-list").getByText("4 challenges").filter({ visible: true })).toBeVisible();
    await owner.getByRole("button", { name: "More" }).click();
    await owner.getByRole("menuitem", { name: "Points settings" }).click();
    await expect(owner.getByRole("dialog", { name: "Points settings" }).getByLabel("Points needed for each level")).toHaveValue("10, 20, 40");
    await owner.keyboard.press("Escape");
    await scene(owner, "challenges-host");
    await owner.getByTestId("challenge-list").getByRole("link", { name: /Write a post/ }).click();
    await expect(owner).toHaveURL(new RegExp(`${hostPage}/challenges/${first.id}`));
    await expect(owner.getByRole("heading", { name: "Write a post", level: 1 })).toBeVisible();
    await scene(owner, "challenge-detail-host");
    await owner.getByRole("link", { name: "All challenges" }).click();
    await expect(owner).toHaveURL(/tab=challenges/);
    expect((await owner.goto(`${hostPage}/challenges/${randomUUID()}`))?.status()).toBe(404);
    // Phone: the top bar holds only the round back button and the round 44px settings button at the right (no title pill); the page keeps its h1 for
    // screen readers; the content starts right under the bar; 44px round add beside the search (settings moved to the bar).
    await owner.goto(`${hostPage}?tab=challenges`);
    await owner.setViewportSize({ width: 390, height: 844 });
    await expect(owner.locator("[data-phone-title] span")).toHaveCount(0);
    await expect(owner.getByRole("heading", { name: "Points", level: 1 })).toHaveCSS("position", "absolute");
    const header = (await owner.locator("[data-shell-header]").boundingBox())!, back = (await owner.locator("[data-phone-back]").boundingBox())!;
    const bar = (await owner.locator("[data-shell-header]").getByRole("button", { name: "Points settings" }).boundingBox())!;
    expect(bar.width).toBeGreaterThanOrEqual(44); expect(bar.height).toBeGreaterThanOrEqual(44);
    expect(bar.x + bar.width).toBeGreaterThan(390 - 24); expect(Math.abs(bar.y - back.y)).toBeLessThan(2);
    await expect(owner.getByRole("button", { name: "More" })).toBeHidden();
    const add = (await owner.getByRole("button", { name: "New challenge" }).boundingBox())!;
    expect(add.width).toBeGreaterThanOrEqual(44); expect(add.height).toBeGreaterThanOrEqual(44);
    expect((await owner.getByTestId("activity-heatmap").boundingBox())!.y - (header.y + header.height)).toBeLessThan(24);
    await owner.locator("[data-shell-header]").getByRole("button", { name: "Points settings" }).click();
    await expect(owner.getByRole("dialog", { name: "Points settings" })).toBeVisible();
    await owner.keyboard.press("Escape");
    await owner.goto(`${hostPage}/challenges/${first.id}`);
    await expect(owner.locator("[data-phone-title] span")).toHaveCount(0);
    await expect(owner.getByRole("heading", { name: "Write a post", level: 2 })).toBeVisible();
    await owner.setViewportSize({ width: 1280, height: 900 });
    // A member cannot open the ministry-side page.
    await ruth.goto(hostPage);
    await expect(ruth.getByTestId("activity-heatmap")).toHaveCount(0);
    await expect(ruth.getByRole("heading", { name: "Points", level: 1 })).toHaveCount(0);
    // A ministry member who is only a plain member of the community gets the access notice, not host controls (the database would refuse them anyway).
    const reader = await addMember(owner, browser, "member", `/api/workspaces/${tenant}`, { width: 1280, height: 900 });
    try {
      expect((await reader.page.request.put("/api/account/profile", { headers, data: { name: "Mary Reader", locale: null, cityRegion: null } })).ok()).toBe(true);
      await join(reader.page, slug);
      for (const path of [hostPage, `${hostPage}/challenges/${first.id}`]) {
        await reader.page.goto(path);
        await expect(reader.page.getByRole("button", { name: /Points settings|Turn on points|New challenge|Join challenge/ })).toHaveCount(0);
        await expect(reader.page.getByTestId("activity-heatmap")).toHaveCount(0);
        await expect(reader.page.getByTestId("challenge-detail")).toHaveCount(0);
      }
    } finally { await reader.context.close(); }

    // Members cannot use host actions even by calling the API.
    expect((await ruth.request.post(points, { headers, data: { action: "create", input: { title: "Mine", goal: "post", target: 1, startsAt: day(-1, 0), endsAt: day(0, 1) } } })).status()).toBe(404);
    expect(errors).toEqual([]);
  } finally {
    await ruthContext.close(); await samContext.close();
  }
});
