import { mkdir } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { releaseSocialConnectionsAfterEach } from "./helpers/social-accounts";
import { settleForAxe } from "./helpers/settle";

// What only the team sees beside a conversation: a note, labels and saved replies, on a phone and a computer, light and dark. The fake provider's
// synthetic conversations only; a saved reply only fills the reply box and nothing is sent.
const expect = base.configure({ timeout: 30_000 });
const shots = process.env.INBOX_SHOTS ?? "/tmp/inbox-team-shots";
const releaseAfter = releaseSocialConnectionsAfterEach();
test.use({ actionTimeout: 30_000, reducedMotion: "reduce", deviceScaleFactor: Number(process.env.SHOT_SCALE ?? 1) });

for (const [width, height, scheme] of [[390, 844, "light"], [390, 844, "dark"], [1440, 900, "light"], [1440, 900, "dark"]] as const) {
  test(`team notes, labels and saved replies at ${width}px, ${scheme}`, async ({ page }) => {
    test.setTimeout(600_000);
    await mkdir(shots, { recursive: true });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme });
    await signIn(page);
    const tenant = (await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
    releaseAfter(tenant);
    expect((await page.request.post(`/api/workspaces/${tenant}/social/connections`, { headers: { origin }, data: { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" } })).status()).toBe(201);
    await page.goto(`/workspaces/${tenant}/social/inbox`);
    await expect(page.getByTestId("row").first()).toBeVisible({ timeout: 180_000 });
    await page.getByTestId("row").first().click();
    const menu = page.getByTestId("team-menu");
    await expect(menu).toBeVisible({ timeout: 180_000 });
    expect((await menu.boundingBox())!.width).toBeGreaterThanOrEqual(43.5);
    const pick = async (name: string) => { await menu.click(); await page.getByRole("menuitem", { name }).click(); };
    const check = async (name: string) => {
      await settleForAxe(page);
      const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations;
      expect(found.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow`).toBe(true);
      await page.screenshot({ path: `${shots}/${name}-${width}-${scheme}.png`, animations: "disabled" });
    };

    // The conversation changes while a note is on its way (as the read mark on opening can): the note still saves, on what is there now.
    const item = new URL(page.url()).searchParams.get("item")!, api = `/api/workspaces/${tenant}/social/inbox/items/${item}`;
    const read = async () => (await (await page.request.get(`${api}/conversation`)).json()).item as { version: number; labelIds: string[] };
    // The read mark can land between the read and the write: on a version conflict, read again.
    const moveOn = async (value: boolean) => expect.poll(async () => (await page.request.patch(api, { headers: { origin }, data: { version: (await read()).version, change: { action: "star", value } } })).status()).toBe(200);
    let meanwhile: (() => Promise<unknown>) | null = null;
    await page.route(`**${api}/notes`, async (route) => {
      if (route.request().method() === "POST" && meanwhile) { const act = meanwhile; meanwhile = null; await act(); }
      await route.continue();
    });

    // A note: written, shown under the messages, changed.
    await menu.click();
    await expect(page.getByRole("menuitem", { name: "Saved reply" })).toBeVisible();
    await check("menu");
    await page.keyboard.press("Escape");
    await pick("Note for your team");
    const note = page.locator("[data-note-panel]");
    await expect(note).toBeVisible();
    await check("note-window");
    await note.getByLabel("Only your team sees this.").fill("I know Maria from the food bank.");
    meanwhile = () => moveOn(true);
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(note).toHaveCount(0);
    const notes = page.getByTestId("team-note");
    await expect(notes).toContainText("Note from you, only for your team");
    await notes.getByRole("button").click();
    await note.getByLabel("Only your team sees this.").fill("I know Maria from the food bank. Two boys, 4 and 7.");
    meanwhile = () => moveOn(false);
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(notes).toContainText("Two boys");
    await expect(note).toHaveCount(0);

    // A teammate's newer text is never written over silently: it is shown first, and saving again is a choice.
    await notes.getByRole("button").click();
    await note.getByLabel("Only your team sees this.").fill("I know Maria from the food bank. Two boys, 4 and 7. Likes mornings.");
    meanwhile = async () => {
      const [theirs] = (await (await page.request.get(`${api}/notes`)).json()).notes as { id: string; version: number }[];
      expect((await page.request.post(`${api}/notes`, { headers: { origin }, data: { action: "update", itemVersion: (await read()).version, id: theirs.id, version: theirs.version, note: "Ruth: she comes on Wednesdays." } })).ok()).toBe(true);
    };
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(note.getByRole("alert")).toHaveText("Someone else changed this note. Check theirs, then save again.");
    await expect(notes).toContainText("Ruth: she comes on Wednesdays.");
    await note.getByRole("button", { name: "Save note" }).click();
    await expect(note).toHaveCount(0);
    await expect(notes).toContainText("Two boys, 4 and 7. Likes mornings.");

    // Labels: a new one is made and put on the conversation.
    await pick("Labels");
    const labels = page.locator("[data-labels-panel]");
    await labels.getByRole("button", { name: "New label" }).click();
    await labels.getByLabel("Label name").fill("Visitor");
    await labels.getByRole("button", { name: "Add", exact: true }).click();
    await expect(labels.getByRole("checkbox")).toBeChecked();
    for (const name of ["Families", "Prayer"]) {
      await labels.getByRole("button", { name: "New label" }).click();
      await labels.getByLabel("Label name").fill(name);
      await labels.getByRole("button", { name: "Add", exact: true }).click();
      await expect(labels.getByRole("checkbox", { name })).toBeChecked();
    }
    await check("labels");
    if (width < 1024) {
      await expect.poll(async () => { const list = (await labels.getByRole("list").first().boundingBox())!; return (await labels.getByRole("button", { name: "Done" }).boundingBox())!.y - list.y - list.height; }, { message: "gap above Done" }).toBeLessThan(40);
    }
    await labels.getByRole("button", { name: "Done" }).click();
    await expect(page.getByTestId("thread-labels")).toContainText("Visitor");
    await check("note");
    if (scheme === "light") await expect(notes.locator("button")).toHaveCSS("background-color", "rgb(251, 240, 211)");

    // A teammate changes the conversation meanwhile: unticking a label still takes, on what is there now.
    const before = await read();
    expect((await page.request.patch(api, { headers: { origin }, data: { version: before.version, change: { action: "star", value: true } } })).ok()).toBe(true);
    await pick("Labels");
    await labels.getByRole("checkbox", { name: "Prayer" }).click();
    await expect.poll(async () => (await read()).labelIds.length).toBe(2);
    await expect(labels.getByRole("checkbox", { name: "Prayer" })).not.toBeChecked();
    await labels.getByRole("button", { name: "Done" }).click();

    // A saved reply: written, then used; it fills the box and sends nothing.
    await pick("Saved reply");
    const saved = page.locator("[data-saved-replies]");
    await saved.getByRole("button", { name: "New saved reply" }).click();
    await check("saved-form");
    await saved.getByLabel("Name").fill("Sunday times");
    await saved.getByLabel("Reply", { exact: true }).fill("Hi {{name}}, we start at ten on Sunday.");
    await saved.getByRole("button", { name: "Save reply" }).click();
    await expect(saved.getByTestId("saved-reply")).toContainText("Sunday times");
    await check("saved");
    await saved.getByRole("button", { name: /^Sunday times/ }).click();
    await saved.getByLabel("name", { exact: true }).fill("Maria");
    await saved.getByRole("button", { name: "Use reply" }).click();
    await expect(saved).toHaveCount(0);
    await expect(page.locator("#inbox-reply")).toHaveValue("Hi Maria, we start at ten on Sunday.");

    // Deleting the note leaves the conversation without it.
    await notes.getByRole("button").click();
    await note.getByRole("button", { name: "Delete note" }).click();
    await expect(notes).toHaveCount(0);
  });
}
