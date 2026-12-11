import { mkdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect as baseExpect, test, type Browser, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Community Live screens: the editor Live step (with sermon notes chosen in the notes picker and published), the member stream page (watch, comment,
// give link, sermon notes, prayer request, prayer wall), the host control room (go live, viewer count, held comments, reports, prayer queue with the
// sender's name, end with no restart) and the non-member answer. Synthetic @example.invalid people only; the video
// host is never contacted (click-to-load is not clicked).
test.use({ actionTimeout: 30000, reducedMotion: "reduce" });
// The dev server compiles each Live route on its first request.
const expect = baseExpect.configure({ timeout: 30000 });
const shots = process.env.LIVE_SHOTS ?? "/tmp/claude-0/s/574244495136/scratchpad/shots-live";
const sizes = [["phone", 390, 844], ["desktop", 1440, 1000]] as const;
const videoHost = /youtube|youtu\.be|ytimg|googlevideo/;

async function shoot(page: Page, name: string, { prepare, touch }: { prepare?: () => Promise<void>; touch?: string } = {}) {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.reload(); await page.waitForTimeout(400);
    for (const [label, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await prepare?.();
      await settleForAxe(page);
      expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations, `${name} ${label} ${scheme}`).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${label} sideways scroll`).toBe(true);
      if (touch && label === "phone") expect(await smallTouchTargets(page, { scope: touch }), `${name} 44px`).toEqual([]);
      await page.screenshot({ path: `${shots}/${name}-${label}-${scheme}.png`, fullPage: true });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}
async function person(browser: Browser, errors: string[], name: string) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await signIn(page, `live-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name, locale: null, cityRegion: null } })).ok()).toBe(true);
  return { context, page };
}
async function join(page: Page, slug: string) {
  await page.goto(`/communities/${slug}`);
  await page.getByRole("button", { name: "Join", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Join Sunday Service" });
  await dialog.getByLabel("I confirm I am 18 or older").click();
  await dialog.getByRole("button", { name: "Join", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/communities/${slug}/forum$`));
}
const pad = (n: number) => String(n).padStart(2, "0");
const localInput = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

test("Community Live: editor step, member stream, comments, prayer requests and the control room", async ({ page, browser }) => {
  test.setTimeout(600000);
  await mkdir(shots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await signIn(page, `live-host-${randomUUID()}@example.invalid`);
  expect((await page.request.put("/api/account/profile", { headers: { origin }, data: { name: "Pastor Grace", locale: null, cityRegion: null } })).ok()).toBe(true);
  const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const slug = `sunday-${Date.now().toString(36)}`;
  const community = (await (await page.request.post(`/api/workspaces/${tenant}/communities`, { headers: { origin }, data: { name: "Sunday Service", slug } })).json()) as { id: string };
  let current = (await (await page.request.get(`/api/workspaces/${tenant}/communities/${community.id}`)).json()) as { version: number };
  current = await (await page.request.patch(`/api/workspaces/${tenant}/communities/${community.id}`, { headers: { origin }, data: { version: current.version, visibility: "listed", allowOpen: true } })).json();
  expect((await page.request.post(`/api/workspaces/${tenant}/communities/${community.id}/publish`, { headers: { origin }, data: { version: current.version, published: true } })).ok()).toBe(true);

  // Editor Live step: a stream with a validated video link, a start time, held comments and a give link.
  await page.goto(`/workspaces/${tenant}/communities/${community.id}/edit`);
  const steps = page.getByRole("navigation", { name: "Community setup" });
  await steps.getByRole("button", { name: /^Live/ }).click();
  await expect(page.getByText("No live streams yet")).toHaveCount(0);
  await page.getByLabel("Title", { exact: true }).fill("Sunday worship");
  await page.getByLabel("Video link", { exact: true }).fill("https://example.invalid/not-a-video");
  await page.getByLabel("Starts", { exact: true }).fill(localInput(new Date(Date.now() + 3600_000)));
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByText("Use a supported video or live stream link.")).toBeVisible();
  await page.getByLabel("Video link", { exact: true }).fill("https://youtu.be/aBcDeFgHiJ1");
  await page.getByLabel("Give link (optional)", { exact: true }).fill("https://example.invalid/give");
  await page.getByRole("button", { name: "Schedule", exact: true }).click();
  await expect(page.getByText("Scheduled. Members see it from 24 hours before it starts.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Live streams" }).getByText("Scheduled")).toBeVisible();
  const openStream = async () => {
    if (await page.getByLabel("Title", { exact: true }).count()) return;
    // A reload opens Basics again; phones list the steps behind the step menu button.
    if (!(await steps.isVisible())) await page.locator("button[aria-expanded]").filter({ hasText: /Step \d+ of 10/ }).click();
    await steps.getByRole("button", { name: /^Live/ }).click();
    await page.getByRole("list", { name: "Live streams" }).getByRole("button").first().click();
  };

  // Sermon notes: a ministry document chosen in the notes picker, then an explicit Publish of the read-only copy.
  expect((await page.request.post(`/api/workspaces/${tenant}/docs`, { headers: { origin }, data: { title: "Sermon outline" } })).ok()).toBe(true);
  const notesField = page.locator("[data-live-notes-field]");
  await expect(notesField.getByText("No document chosen")).toBeVisible();
  await notesField.getByRole("button", { name: "Choose document", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Choose sermon notes" });
  await expect(picker.getByRole("button", { name: "Use as notes" })).toBeDisabled();
  await picker.getByRole("option", { name: /Sermon outline/ }).click();
  await shoot(page, "editor-notes-picker", { touch: "[data-live-notes-picker]", prepare: async () => {
    await openStream();
    const dialog = page.getByRole("dialog", { name: "Choose sermon notes" });
    if (!(await dialog.count())) await notesField.getByRole("button", { name: /^(Choose|Change) document$/ }).click();
    await expect(dialog.getByRole("option", { name: /Sermon outline/ })).toBeVisible();
  } });
  if (await picker.getByRole("button", { name: "Use as notes" }).isDisabled()) await picker.getByRole("option", { name: /Sermon outline/ }).click();
  await picker.getByRole("button", { name: "Use as notes" }).click();
  await expect(picker).toHaveCount(0);
  await expect(notesField.locator("[data-live-notes-doc]")).toHaveText("Sermon outline");
  await expect(notesField.getByText("Not published")).toBeVisible();
  await notesField.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(notesField.getByRole("button", { name: "Publish again", exact: true })).toBeVisible();
  await expect(notesField.getByRole("button", { name: "Unpublish", exact: true })).toBeVisible();
  await shoot(page, "editor-live-step", { prepare: openStream });
  const [event] = (await (await page.request.get(`/api/communities/${slug}/live`)).json()) as { id: string; state: string }[];
  expect(event.state).toBe("scheduled");

  const member = await person(browser, errors, "Martha"), outsider = await person(browser, errors, "Oscar");
  try {
    await join(member.page, slug);
    const m = member.page;

    // A non-member never sees the stream: the page answers with the community's public page and the API with 404.
    await outsider.page.goto(`/communities/${slug}/live`);
    await expect(outsider.page).toHaveURL(new RegExp(`/communities/${slug}$`));
    await expect(outsider.page.getByText("Sunday worship")).toHaveCount(0);
    expect((await outsider.page.request.get(`/api/communities/${slug}/live/${event.id}`)).status()).toBe(404);
    expect((await outsider.page.request.get(`/api/communities/${slug}/live/${event.id}/comments`)).status()).toBe(404);

    // The member sees the scheduled stream; nothing is requested from the video host before play.
    const hosts: string[] = [];
    m.on("request", (request) => { if (videoHost.test(new URL(request.url()).hostname)) hosts.push(request.url()); });
    await m.goto(`/communities/${slug}/live`);
    await expect(m.getByRole("heading", { name: "Sunday worship", level: 1 })).toBeVisible();
    await expect(m.locator("[data-live-stream]")).toHaveAttribute("data-live-stream", "scheduled");
    await expect(m.getByText("Comments open when the stream starts.")).toBeVisible();
    // The published sermon notes: the read-only copy of the chosen document.
    await m.getByRole("tab", { name: "Sermon notes", exact: true }).click();
    await expect(m.locator("[data-live-notes]").getByRole("heading", { name: "Sermon outline" })).toBeVisible();
    await m.getByRole("tab", { name: "Live comments", exact: true }).click();
    await expect(m.getByRole("link", { name: "Live", exact: true }).first()).toBeVisible();
    expect(hosts).toEqual([]);

    // Host control room: go live.
    await page.goto(`/communities/${slug}/live/control-room?event=${event.id}`);
    await expect(page.getByRole("heading", { name: "Control room", level: 1 })).toBeVisible();
    await page.getByRole("button", { name: "Go live", exact: true }).click();
    await page.getByRole("alertdialog", { name: "Go live now?" }).getByRole("button", { name: "Go live", exact: true }).click();
    await expect(page.locator("[data-live-control]")).toHaveAttribute("data-live-control", "live");
    await expect(page.getByRole("button", { name: "End stream", exact: true })).toBeVisible();

    // The member watches (heartbeat), comments (held for approval) and sees the give link.
    const beat = m.waitForResponse((response) => response.url().endsWith(`/live/${event.id}/heartbeat`) && response.request().method() === "POST");
    await m.reload();
    expect((await beat).ok()).toBe(true);
    await expect(m.locator("[data-live-stream]")).toHaveAttribute("data-live-stream", "live");
    await expect(m.getByRole("link", { name: /^Give/ })).toHaveAttribute("href", "https://example.invalid/give");
    await m.getByRole("textbox", { name: "Add a comment" }).fill("Amen, thank you for this word");
    await m.getByRole("button", { name: "Send message", exact: true }).click();
    const mine = m.locator("[data-live-comment]").filter({ hasText: "Amen, thank you for this word" });
    await expect(mine).toHaveAttribute("data-live-comment", "held");
    await expect(mine.getByText("Waiting for approval")).toBeVisible();
    expect(hosts).toEqual([]);

    // Viewer count and the held comment in the control room; approving shows it to everyone.
    await page.reload();
    await expect(page.locator('[data-live-stat="viewers"] [data-live-stat-value]')).toHaveAttribute("data-live-stat-value", "1");
    await expect(page.locator('[data-live-stat="held"] [data-live-stat-value]')).toHaveAttribute("data-live-stat-value", "1");
    await shoot(page, "control-room-stream", { touch: "[data-live-control]" });
    await page.getByRole("tab", { name: /^Comments/ }).click();
    const held = page.getByRole("region", { name: "Held comments" }).or(page.locator("section").filter({ has: page.getByRole("heading", { name: "Held comments" }) }));
    await expect(held.getByText("Amen, thank you for this word")).toBeVisible();
    await shoot(page, "control-room-comments", { prepare: async () => { await page.getByRole("tab", { name: /^Comments/ }).click(); } });
    await page.getByRole("tab", { name: /^Comments/ }).click();
    await held.getByRole("button", { name: "Approve", exact: true }).first().click();
    await expect(page.getByText("No held comments")).toBeVisible();
    await expect(mine).toHaveAttribute("data-live-comment", "visible", { timeout: 20000 });
    await shoot(m, "member-stream", { touch: "[data-live-stream]" });

    // A second member reports the comment; the host hides it from the reports queue.
    await join(outsider.page, slug);
    const o = outsider.page;
    await o.goto(`/communities/${slug}/live`);
    const theirs = o.locator("[data-live-comment]").filter({ hasText: "Amen, thank you for this word" });
    await theirs.getByRole("button", { name: /^Report message/ }).click();
    const report = o.getByRole("dialog", { name: "Report message" });
    await report.getByLabel("Spam or advertising").click();
    await report.getByRole("button", { name: "Send report" }).click();
    await expect(report.getByRole("status")).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: /^Comments/ }).click();
    const reports = page.locator("section").filter({ has: page.getByRole("heading", { name: "Reported comments" }) });
    await expect(reports.getByText("1 report")).toBeVisible();
    await expect(reports.getByText("Amen, thank you for this word")).toBeVisible();
    await reports.getByRole("button", { name: "Hide", exact: true }).click();
    await expect(page.getByText("No reported comments")).toBeVisible();
    await expect(theirs).toHaveCount(0, { timeout: 20000 });

    // Prayer request: explicit identity choice, consent, separate wall opt-in; the notice says who can see the author.
    await m.getByRole("button", { name: "Prayer request", exact: true }).click();
    const sheet = m.getByRole("dialog", { name: "Send a prayer request" });
    await expect(sheet.getByText(/owners, admins and moderators can always see who sent a request/)).toBeVisible();
    await sheet.getByLabel("Your request").fill("Please pray for my mother's recovery");
    await expect(sheet.getByRole("button", { name: "Send request" })).toBeDisabled();
    await sheet.getByRole("radio", { name: "Post anonymously" }).click();
    await sheet.getByText("Owners, admins and moderators may read my request privately").click();
    await sheet.getByText("Also share it on the prayer wall").click();
    await shoot(m, "member-prayer-sheet", { prepare: async () => {
      if (!(await m.getByRole("dialog", { name: "Send a prayer request" }).count())) await m.getByRole("button", { name: "Prayer request", exact: true }).click();
    } });
    if (!(await sheet.getByLabel("Your request").inputValue())) {
      await sheet.getByLabel("Your request").fill("Please pray for my mother's recovery");
      await sheet.getByRole("radio", { name: "Post anonymously" }).click();
      await sheet.getByText("Owners, admins and moderators may read my request privately").click();
      await sheet.getByText("Also share it on the prayer wall").click();
    }
    await sheet.getByRole("button", { name: "Send request" }).click();
    await expect(sheet.getByRole("status")).toHaveText("Thank you. Your request was sent to the prayer team.");

    // Host review queue: anonymous to members, asked for the wall; praying, then published to the wall.
    await page.getByRole("tab", { name: "Prayer", exact: true }).click();
    const queue = page.locator("[data-live-prayer-queue]");
    await expect(queue.getByText("Please pray for my mother's recovery")).toBeVisible();
    await expect(queue.getByText("Anonymous to members")).toBeVisible();
    // Owners, admins and moderators always see who sent it, even when it is anonymous to members.
    await expect(queue.locator("[data-prayer-sender]")).toHaveText("Martha");
    await expect(queue.getByText("Asked for the wall")).toBeVisible();
    await shoot(page, "control-room-prayer", { prepare: async () => { await page.getByRole("tab", { name: "Prayer", exact: true }).click(); await expect(queue.getByText("Please pray for my mother's recovery")).toBeVisible(); } });
    await page.getByRole("tab", { name: "Prayer", exact: true }).click();
    await queue.getByRole("button", { name: "Praying", exact: true }).click();
    await expect(queue.getByText("Praying", { exact: true }).first()).toBeVisible();
    await queue.getByRole("button", { name: "Publish to wall", exact: true }).click();
    await expect(queue.getByText("On the wall")).toBeVisible();
    // The member-facing wall read carries no author for an anonymous request.
    const wall = (await (await m.request.get(`/api/communities/${slug}/live/${event.id}/prayer`)).json()) as { requests: { displayName: string | null; authorId?: string }[] };
    expect(wall.requests).toHaveLength(1);
    expect(wall.requests[0].displayName).toBeNull();
    expect(wall.requests[0].authorId).toBeUndefined();
    // The member's prayer wall tab: the published request, no author.
    const memberWall = m.locator("[data-live-prayer-wall]");
    const openWall = async () => {
      await m.getByRole("tab", { name: "Prayer wall", exact: true }).click();
      await expect(memberWall.getByText("Please pray for my mother's recovery")).toBeVisible();
    };
    // The request sheet is still open on its thank-you note; close it first.
    await m.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await openWall();
    await expect(memberWall.getByText("Martha")).toHaveCount(0);
    await shoot(m, "member-prayer-wall", { touch: "[data-live-stream]", prepare: openWall });

    // End the stream: no way to go live again (founder, 10 Dec 2026).
    await page.getByRole("tab", { name: "Stream", exact: true }).click();
    await page.getByRole("button", { name: "End stream", exact: true }).click();
    const end = page.getByRole("alertdialog", { name: "End this stream?" });
    await expect(end.getByText("An ended stream can't go live again. Schedule a new stream instead.")).toBeVisible();
    await end.getByRole("button", { name: "End stream", exact: true }).click();
    await expect(page.locator("[data-live-control]")).toHaveAttribute("data-live-control", "ended");
    await expect(page.getByRole("button", { name: "Go live", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Show replay", exact: true })).toBeVisible();
    await m.reload();
    await expect(m.locator("[data-live-stream]")).toHaveAttribute("data-live-stream", "ended");
    await expect(m.getByText("Comments are closed.")).toBeVisible();
    await expect(m.getByRole("link", { name: /^Give/ })).toHaveCount(0);

    // A member is not a host: the control room is not found.
    expect((await m.goto(`/communities/${slug}/live/control-room`))?.status()).toBe(404);
    expect(hosts).toEqual([]);
  } finally {
    await member.context.close(); await outsider.context.close();
  }
  // Not from these screens: the root layout's inline theme script (React dev warning) and the server's pg deprecation notice forwarded to the console.
  expect(errors.filter((message) => !/Hydration|hydrat|Encountered a script tag|DeprecationWarning/i.test(message))).toEqual([]);
});
