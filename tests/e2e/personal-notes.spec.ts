import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";

// Personal Notes: write on a full screen with the Docs editor, Markdown formats as it is typed, autosave, folders, pinning and delete. Synthetic data only.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });

async function audit(page: Page, name: string, scope = "main") {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope, heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${mode} sideways`).toBe(true);
    await page.screenshot({ path: `audit-shots/personal-${name}-390-${mode}.png`, caret: "initial" });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}
type Note = { id: string; kind: string; title: string; body: string; pinned: boolean; folderId: string | null };
const notes = async (page: Page) => (await (await page.request.get("/api/account/notes")).json()) as { notes: Note[]; folders: { id: string; name: string }[] };

const newNote = async (page: Page) => {
  await page.locator("[data-notes-list] [data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "New note" }).click();
};

test("Notes: write with Markdown shortcuts, autosave, folder, pin and delete", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/notes");
  const list = page.locator("[data-notes-list]");
  await expect(list.getByText("No notes yet")).toBeVisible();

  // A folder from the ••• sheet.
  await list.locator("[data-phone-more]").click();
  await page.getByRole("dialog").getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Folder name").fill("Sermons");
  await page.getByRole("button", { name: "Create folder" }).click();
  await expect.poll(async () => (await notes(page)).folders.map((folder) => folder.name)).toEqual(["Sermons"]);

  // Write: headings, lists, checklists and quotes format as they are typed.
  await newNote(page);
  const editor = page.locator("[data-note-editor]"), body = editor.getByRole("textbox", { name: "Note text" });
  await editor.getByRole("textbox", { name: "Title" }).fill("Sunday sermon");
  await editor.getByRole("textbox", { name: "Title" }).press("Enter");
  await body.pressSequentially("# Faith\nHeard **today**.\n- first\nsecond\n\n[ ] pray\n\n> Walk by faith\n\nDone.");
  await expect(body.getByRole("heading", { level: 1, name: "Faith" })).toBeVisible();
  await expect(body.locator("strong")).toHaveText("today");
  await expect(body.locator("ul li").first()).toContainText("first");
  await expect(body.locator('[data-type="taskList"] li')).toContainText("pray");
  await expect(body.locator("blockquote")).toContainText("Walk by faith");
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();
  await expect.poll(async () => (await notes(page)).notes[0]?.body).toContain("Done.");
  const saved = (await notes(page)).notes[0];
  for (const part of ["# Faith", "**today**", "- first", "- second", "- [ ] pray", "> Walk by faith"]) expect(saved.body).toContain(part);
  await expect(page).toHaveURL(new RegExp(`/account/notes/${saved.id}$`));
  await audit(page, "note-editor");
  // Bold and Italic are on the row above the keyboard, and a long title wraps on a narrow phone.
  await body.click();
  await expect(page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Italic" })).toBeVisible();
  const heading = editor.getByRole("textbox", { name: "Title" }), line = (await heading.boundingBox())!.height;
  await page.setViewportSize({ width: 320, height: 740 });
  await heading.fill("Sunday sermon notes about the love of the Father and walking by faith");
  await expect.poll(async () => (await heading.boundingBox())!.height).toBeGreaterThan(line);
  await heading.fill("Sunday sermon");
  // The title and the first line read as one text, and the to-do lines up under the bullets.
  const top = (await heading.boundingBox())!, first = (await body.getByRole("heading", { level: 1 }).boundingBox())!;
  expect(first.y - (top.y + top.height), "gap under the title").toBeLessThanOrEqual(20);
  const bullet = (await body.locator("ul li p").first().boundingBox())!, todo = (await body.locator('[data-type="taskList"] p').first().boundingBox())!;
  expect(Math.abs(todo.x - bullet.x), "to-do text lines up with bullet text").toBeLessThanOrEqual(3);
  const box = (await body.locator('[data-type="taskList"] input').boundingBox())!;
  // The box starts where the text does, and on the desktop two to-do rows never touch (measured again below at 390).
  const paragraph = (await body.getByText("Done.", { exact: true }).boundingBox())!;
  expect(Math.abs(box.x - paragraph.x), "tick box starts with the text").toBeLessThanOrEqual(2);
  // The same tick box as in Docs.
  expect([Math.round(box.width), Math.round(box.height)], "tick box size").toEqual([24, 24]);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2 + 18);
  await expect(body.locator('[data-type="taskList"] input')).toBeChecked();
  // The box itself sits under the label's larger tap area.
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(body.locator('[data-type="taskList"] input')).not.toBeChecked();
  await page.setViewportSize({ width: 390, height: 844 });
  // Two to-dos: each row is at least 44px, and the lower edge of the first one's tap area ticks only the first.
  // The row above the keyboard offers Indent only once the editor itself has the caret in a list: keys sent before that go where the caret still was
  // (the last paragraph), and Enter splits that instead of the to-do.
  const indent = page.locator("[data-docs-keyboard-bar]").getByRole("button", { name: "Indent" });
  await body.getByText("Done.", { exact: true }).click();
  await expect(indent).toBeDisabled();
  await body.locator('[data-type="taskList"] p').first().click();
  await expect(body).toBeFocused();
  await expect(indent).toBeEnabled();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("give thanks");
  const todos = body.locator('[data-type="taskList"] > li'), ticks = todos.locator("input");
  await expect(todos).toHaveCount(2);
  const row = (await todos.first().boundingBox())!, mark = (await ticks.first().boundingBox())!;
  expect(row.height, "to-do row").toBeGreaterThanOrEqual(44);
  await page.mouse.click(mark.x + mark.width / 2, row.y + row.height - 2);
  await expect(ticks.first()).toBeChecked();
  await expect(ticks.nth(1)).not.toBeChecked();
  await page.mouse.click(mark.x + mark.width / 2, mark.y + mark.height / 2);
  await expect(ticks.first()).not.toBeChecked();

  // Pin it and file it; a reload keeps the text and its formatting.
  await editor.getByRole("button", { name: "Note actions" }).click();
  const actions = page.locator("[data-note-actions]");
  await audit(page, "note-actions", "[data-note-actions]");
  await actions.getByRole("button", { name: "Pin", exact: true }).click();
  await editor.getByRole("button", { name: "Note actions" }).click();
  await actions.getByRole("button", { name: "Sermons" }).click();
  await expect.poll(async () => { const row = (await notes(page)).notes[0]; return [row.pinned, !!row.folderId]; }).toEqual([true, true]);
  await page.reload();
  await expect(body.getByRole("heading", { level: 1, name: "Faith" })).toBeVisible();
  await expect(body.locator('[data-type="taskList"] li').first()).toContainText("pray");

  // A narrow phone with the keyboard open: the line being typed stays above the formatting row.
  await page.setViewportSize({ width: 320, height: 420 });
  // Typing starts once the smaller screen has laid out, as it would for a person.
  await page.waitForFunction(() => new Promise<boolean>((done) => { const height = () => document.querySelector("[data-docs-scroll]")?.clientHeight, before = height(); setTimeout(() => done(innerHeight === 420 && before === height()), 300); }));
  await body.locator("p").last().click();
  // A person cannot type within a few milliseconds of a tap; the test can, before the browser has told the editor where the tap put the cursor.
  await page.waitForFunction(() => new Promise<boolean>((done) => setTimeout(() => done([...document.querySelectorAll("[data-docs-scroll] p")].at(-1)!.contains(getSelection()!.anchorNode) && !!document.activeElement?.closest("[data-docs-scroll]")), 300)));
  await page.keyboard.press("End");
  for (let line = 0; line < 6; line += 1) { await page.keyboard.press("Enter"); await page.keyboard.type(`line ${line}`); }
  await expect(body.locator("p").last(), "the six lines are typed at the end of the note").toHaveText("line 5");
  // On failure the message says where everything was.
  await expect(async () => {
    const state = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>("[data-docs-scroll]")!, paragraphs = [...scroller.querySelectorAll("p")];
      return { gap: document.querySelector("[data-docs-keyboard-bar]")!.getBoundingClientRect().top - paragraphs.at(-1)!.getBoundingClientRect().bottom, barY: document.querySelector("[data-docs-keyboard-bar]")!.getBoundingClientRect().top,
        scrollTop: scroller.scrollTop, height: scroller.clientHeight, content: scroller.scrollHeight, focused: document.activeElement?.tagName + " " + (document.activeElement?.getAttribute("aria-label") ?? ""), paragraphs: paragraphs.map((item) => item.textContent) };
    });
    expect(state.gap, JSON.stringify(state)).toBeGreaterThanOrEqual(0);
  }).toPass({ timeout: 30_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();

  // Back to the list: the row, Favorites and the folder; then delete.
  await editor.getByRole("button", { name: "Back to notes" }).click();
  await expect(page).toHaveURL(/\/account\/notes$/);
  await list.getByRole("button", { name: "Favorites" }).click();
  await expect(list.locator('[data-note-row="note"]')).toContainText("Sunday sermon");
  await audit(page, "notes-list");
  await list.locator('[data-note-row="note"]').click();
  await editor.getByRole("button", { name: "Note actions" }).click();
  await actions.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete note" }).click();
  await expect(page).toHaveURL(/\/account\/notes$/);
  await expect.poll(async () => (await notes(page)).notes.length).toBe(0);
});

test("Notes: a quick note keeps its exact text, and a conflict keeps both texts", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const post = async (data: object) => (await (await page.request.post("/api/account/notes", { data, headers: { Origin: new URL(page.url()).origin } })).json()) as { id: string; version: number };
  await page.goto("/account/notes");
  const typed = "* milk and *bread*\n-- signed, me\n# 1 priority\nsnake_case_name (two) <three>";
  const quick = await post({ action: "note", title: "Quick", body: typed });
  const editor = page.locator("[data-note-editor]"), body = editor.getByRole("textbox", { name: "Note text" });

  // Pinning (a save without edits) leaves the text byte for byte.
  await page.goto(`/account/notes/${quick.id}`);
  await editor.getByRole("button", { name: "Note actions" }).click();
  await page.locator("[data-note-actions]").getByRole("button", { name: "Pin", exact: true }).click();
  await expect.poll(async () => (await notes(page)).notes[0]).toMatchObject({ pinned: true, body: typed });

  // Another device saves first: this text is kept, and the person chooses.
  await page.reload();
  const current = (await notes(page)).notes[0] as Note & { version: number };
  await post({ action: "save", id: quick.id, version: current.version, body: "Changed on the other device" });
  await editor.getByRole("textbox", { name: "Title" }).fill("Mine");
  await expect(editor.locator("[data-note-conflict]")).toBeVisible();
  await audit(page, "note-conflict", "[data-note-editor]");
  await expect(body).toContainText("milk");
  // A key pressed just before choosing is kept too.
  await body.press("End");
  await body.pressSequentially("!");
  // The first answer is lost after the copy was made; the words typed after it still reach that copy.
  let cut = 1;
  await page.route("**/api/account/notes", async (route) => {
    if (route.request().method() !== "POST" || route.request().postDataJSON().action !== "note" || cut === 0) return route.continue();
    cut -= 1;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await editor.getByRole("button", { name: "Keep both" }).click();
  const choose = page.getByRole("alertdialog");
  await choose.getByRole("button", { name: "Keep both" }).click();
  await expect(choose).toContainText("Couldn't save the copy");
  await choose.getByRole("button", { name: "Cancel" }).click();
  // The closed dialog hands focus back to its button; typing starts after that, as it would for a person.
  await expect(editor.getByRole("button", { name: "Keep both" })).toBeFocused();
  await body.press("End");
  await body.pressSequentially(" afterwards");
  await expect(body).toContainText(" afterwards");
  await editor.getByRole("button", { name: "Keep both" }).click();
  await choose.getByRole("button", { name: "Keep both" }).click();
  await expect.poll(async () => (await notes(page)).notes.map((note) => note.body).sort()).toHaveLength(2);
  expect((await notes(page)).notes.map((note) => note.body)).toContain("Changed on the other device");
  await expect.poll(async () => (await notes(page)).notes.some((note) => note.body.includes("afterwards"))).toBe(true);
  expect((await notes(page)).notes).toHaveLength(2);
  expect((await notes(page)).notes.map((note) => note.body).find((text) => text.includes("!"))).toContain("-- signed, me");
});

test("Notes: saving survives non-stop typing, a cut answer and leaving offline", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  // Opened from the list, so Back is a step inside the app.
  await page.goto("/account/notes");
  await newNote(page);
  const editor = page.locator("[data-note-editor]"), body = editor.getByRole("textbox", { name: "Note text" }), status = editor.locator("[data-note-status]");
  await expect(body).toBeVisible();

  // The first answer is lost after the server saved: typing goes on and there is still one note.
  let cut = 1;
  await page.route("**/api/account/notes", async (route) => {
    if (route.request().method() !== "POST" || cut === 0) return route.continue();
    cut -= 1;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await body.pressSequentially("First");
  await expect(status).toHaveAttribute("data-note-status", "failed");
  await body.pressSequentially(" second");
  await expect(status).toHaveAttribute("data-note-status", "saved");
  expect((await notes(page)).notes.map((note) => note.body)).toEqual(["First second"]);

  // Typing without a pause is saved before it stops.
  await body.press("Enter");
  const typing = body.pressSequentially("steady ".repeat(14), { delay: 100 });
  await expect(status).not.toHaveAttribute("data-note-status", "saved");
  await expect.poll(async () => (await notes(page)).notes[0].body, { timeout: 8_000 }).toContain("steady");
  await typing;
  await expect(status).toHaveAttribute("data-note-status", "saved");

  // Offline, Back asks before anything is lost.
  await page.unrouteAll({ behavior: "wait" });
  await page.context().setOffline(true);
  await body.pressSequentially(" unsent");
  await expect(status).toHaveAttribute("data-note-status", "failed");
  await page.evaluate(() => window.history.back());
  const leave = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Stay" }).click();
  await expect(body).toContainText("unsent");
  // Back online it is saved without pressing anything.
  await page.context().setOffline(false);
  await expect(status).toHaveAttribute("data-note-status", "saved");
  await expect.poll(async () => (await notes(page)).notes[0].body).toContain("unsent");

  // With a connection and a save that still fails, "Try again" saves.
  await page.route("**/api/account/notes", (route) => route.request().method() === "POST" ? route.abort("connectionreset") : route.continue());
  await body.pressSequentially(" later");
  await expect(status).toHaveAttribute("data-note-status", "failed");
  await page.unrouteAll({ behavior: "wait" });
  await editor.getByRole("button", { name: "Try again" }).click();
  await expect.poll(async () => (await notes(page)).notes[0].body).toContain("later");
});

test("Notes: a long note in another script saves, and Back waits for every save under way", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const long = "молитва ".repeat(5_800).trim();
  await page.goto("/account/notes");
  await newNote(page);
  const editor = page.locator("[data-note-editor]"), title = editor.getByRole("textbox", { name: "Title" }), status = editor.locator("[data-note-status]");
  await editor.getByRole("textbox", { name: "Note text" }).fill(long);
  await expect(status).toHaveAttribute("data-note-status", "saved");
  expect((await notes(page)).notes[0].body).toBe(long);

  // The first save is slow and every one after it is refused; the timer and Back both wait for it.
  let posts = 0, release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/account/notes", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    posts += 1;
    if (posts > 1) { await new Promise((resolve) => setTimeout(resolve, 1_500)); return route.fulfill({ status: 500, json: {} }); }
    await held;
    await route.continue();
  });
  await title.fill("First");
  await expect.poll(() => posts).toBe(1);
  await title.fill("Second");
  await page.waitForTimeout(1_200);
  await page.evaluate(() => window.history.back());
  release();
  const leave = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(leave).toBeVisible();
  await leave.getByRole("button", { name: "Stay" }).click();
  await expect(title).toHaveValue("Second");
});

test("Notes on desktop: the list on the left, the open note with its toolbar on the right", async ({ page }) => {
  test.setTimeout(600_000);
  await mkdir("audit-shots", { recursive: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto("/account/notes");
  const headers = { Origin: new URL(page.url()).origin };
  const folder = (await (await page.request.post("/api/account/notes", { headers, data: { action: "folder", name: "Sermons" } })).json()) as { id: string };
  for (const data of [{ title: "Sunday sermon", body: "# Faith\n\nWalk by faith.\n\n- [ ] pray", pinned: true, folderId: folder.id }, { title: "Shopping", body: "bread" }])
    expect((await page.request.post("/api/account/notes", { headers, data: { action: "note", ...data } })).ok()).toBe(true);
  await page.reload();
  const pane = page.locator("[data-notes-pane]"), rows = pane.locator("[data-note-row]");
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Sunday sermon");
  await expect(rows.first().getByRole("img", { name: "Pinned" })).toBeVisible();
  await pane.getByRole("button", { name: "Favorites" }).click();
  await expect(rows).toHaveCount(1);
  await pane.getByRole("button", { name: "All", exact: true }).click();
  await pane.getByRole("searchbox", { name: "Search notes" }).fill("bread");
  await expect(rows).toHaveCount(1);
  await pane.getByRole("searchbox", { name: "Search notes" }).fill("");
  // The folder is the fourth pill; all four stay on one line.
  const folderPill = pane.getByRole("button", { name: /^Folder:/ });
  expect(Math.abs((await folderPill.boundingBox())!.y - (await pane.getByRole("button", { name: "Favorites" }).boundingBox())!.y)).toBeLessThan(2);
  await folderPill.click();
  await page.getByRole("menuitemradio", { name: "Sermons" }).click();
  await expect(folderPill).toContainText("Sermons");
  await expect(rows).toHaveCount(1);
  await rows.first().click();

  const editor = page.locator("[data-note-editor]");
  await expect(editor.locator("[data-docs-toolbar-bar]").getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(rows.filter({ hasText: "Sunday sermon" })).toHaveAttribute("aria-current", "page");
  // The folder chosen in the list is still chosen beside the open note.
  await expect(folderPill).toContainText("Sermons");
  await folderPill.click();
  await page.getByRole("menuitemradio", { name: "All notes" }).click();
  // ••• is a small menu here, with the same actions as the phone's sheet.
  await editor.getByRole("button", { name: "Note actions" }).click();
  await expect(page.getByRole("menu").getByRole("menuitem", { name: "Unpin" })).toBeVisible();
  const menu = await new AxeBuilder({ page }).include("[role=menu]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(menu.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  const title = editor.getByRole("textbox", { name: "Title" });
  await title.fill("Sunday sermon on faith");
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();
  await expect(rows.filter({ hasText: "Sunday sermon on faith" })).toHaveCount(1);
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const mode of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
      await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
      await settleForAxe(page);
      const result = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${width} ${mode} axe`).toEqual([]);
      // The two panes fit the screen. The member shell itself is 18px taller than the screen on every page (its inset margin around a min-h-dvh frame).
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("[data-notes-pane]")!.parentElement!.getBoundingClientRect().bottom <= innerHeight), `${width} ${mode} the panes fit the screen`).toBe(true);
      await page.screenshot({ path: `audit-shots/personal-notes-desktop-${width}-${mode}.png`, caret: "initial" });
    }
  }
});

test("Notes on desktop: a long folder name is shortened and the four pills stay on one line", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto("/account/notes");
  const headers = { Origin: new URL(page.url()).origin };
  expect((await page.request.post("/api/account/notes", { headers, data: { action: "folder", name: "Sermons and studies for the whole year" } })).ok()).toBe(true);
  expect((await page.request.post("/api/account/notes", { headers, data: { action: "note", title: "Loose", body: "" } })).ok()).toBe(true);
  await page.reload();
  const pane = page.locator("[data-notes-pane]"), pill = pane.getByRole("button", { name: /^Folder:/ });
  await pill.click();
  await page.getByRole("menuitemradio", { name: /Sermons and studies/ }).click();
  await expect(pane.getByText("No notes in this folder")).toBeVisible();
  for (const width of [1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const edge = (await pane.boundingBox())!, first = (await pane.getByRole("button", { name: "All", exact: true }).boundingBox())!, last = (await pill.boundingBox())!;
    const arrow = (await pill.locator("svg").boundingBox())!;
    expect(first.x, `${width} All is not cut`).toBeGreaterThanOrEqual(edge.x);
    expect(last.x + last.width, `${width} the folder pill is inside the column`).toBeLessThanOrEqual(edge.x + edge.width);
    expect(arrow.width, `${width} arrow`).toBeGreaterThan(10);
    expect(arrow.x + arrow.width, `${width} arrow inside its pill`).toBeLessThanOrEqual(last.x + last.width);
    expect(Math.abs(first.y - last.y), `${width} one line`).toBeLessThan(2);
    await page.screenshot({ path: `audit-shots/personal-notes-pills-${width}.png` });
  }
});

test("Notes on desktop: Back while still saving updates the list", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto("/account/notes");
  const headers = { Origin: new URL(page.url()).origin };
  expect((await page.request.post("/api/account/notes", { headers, data: { action: "note", title: "Before", body: "text" } })).ok()).toBe(true);
  await page.reload();
  const pane = page.locator("[data-notes-pane]"), editor = page.locator("[data-note-editor]");
  await pane.locator("[data-note-row]").filter({ hasText: "Before" }).click();
  await expect(editor.getByRole("textbox", { name: "Note text" })).toBeVisible();
  let release = () => {}, held = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/account/notes", async (route) => {
    if (route.request().method() === "POST" && !held) { held = true; await gate; }
    await route.continue();
  });
  await editor.getByRole("textbox", { name: "Title" }).fill("After");
  await expect.poll(() => held).toBe(true);
  await page.goBack();
  // The guard saves first; either way the list ends with the new title.
  release();
  const stay = page.getByRole("alertdialog", { name: "Leave without saving?" });
  if (await stay.isVisible()) await stay.getByRole("button", { name: "Leave" }).click();
  await expect(page).toHaveURL(/\/account\/notes$/);
  await expect(pane.locator("[data-note-row]").filter({ hasText: "After" })).toHaveCount(1);
});

// "New note" right after a new note must start a second note, never write over the first (the first save only changes the address).
test("Notes: a new note begun after a new note never overwrites it", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto("/account/notes/new");
  const editor = page.locator("[data-note-editor]"), title = editor.getByRole("textbox", { name: "Title" }), pane = page.locator("[data-notes-pane]");
  const titles = async () => (await notes(page)).notes.filter((note) => note.kind === "note").map((note) => note.title).sort();
  const newNoteLink = pane.getByRole("link", { name: "New note" });
  await title.fill("First");
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();
  // A folder made now must leave the address on the saved note.
  const saved = page.url();
  await pane.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Folder name").fill("Later");
  await page.getByRole("button", { name: "Create folder" }).click();
  await pane.getByRole("button", { name: /^Folder:/ }).click();
  await expect(page.getByRole("menuitemradio", { name: "Later" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect.poll(() => page.url()).toBe(saved);
  await newNoteLink.click();
  await expect(title).toHaveValue("");
  await title.fill("Second");
  await expect.poll(titles).toEqual(["First", "Second"]);
  // Begun while the note before it is still saving.
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();
  await newNoteLink.click();
  await expect(title).toHaveValue("");
  let release = () => {}, held = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/account/notes", async (route) => {
    if (route.request().method() === "POST" && !held) { held = true; await gate; }
    await route.continue();
  });
  await title.fill("Third");
  await expect.poll(() => held).toBe(true);
  await newNoteLink.click();
  release();
  await expect(title).toHaveValue("");
  await title.fill("Fourth");
  await expect.poll(titles).toEqual(["First", "Fourth", "Second", "Third"]);
  await expect(pane.locator("[data-note-row]")).toHaveCount(4);

  // A phone has no "New note" on the open note: a second one starts from the list, and is a second note.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/account/notes/new");
  await title.fill("Phone one");
  await expect(editor.locator("[data-note-status=saved]")).toBeVisible();
  await expect(page.getByRole("link", { name: "New note" })).toHaveCount(0);
  await editor.getByRole("button", { name: "Back" }).click();
  await newNote(page);
  await expect(title).toHaveValue("");
  await title.fill("Phone two");
  await expect.poll(titles).toEqual(["First", "Fourth", "Phone one", "Phone two", "Second", "Third"]);
});

test("Notes: a refused save says why and keeps the text", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto("/account/notes");
  await newNote(page);
  const editor = page.locator("[data-note-editor]"), body = editor.getByRole("textbox", { name: "Note text" });
  const why = "There is no room for more. Delete some older ones, then try again. What you typed is still here.";
  await page.route("**/api/account/notes", (route) => route.request().method() === "POST" ? route.fulfill({ status: 429, json: { error: why } }) : route.continue());
  await body.pressSequentially("Kept words");
  await expect(editor.locator("[data-note-why]")).toHaveText(why);
  await expect(body).toContainText("Kept words");
});
