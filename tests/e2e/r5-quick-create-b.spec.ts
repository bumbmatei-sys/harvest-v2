import { mkdir, readFile } from "node:fs/promises";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { expect as base, test, type Page } from "./helpers/test";
import { origin, signIn } from "./helpers/session";
import { settleForAxe } from "./helpers/settle";
import { smallTouchTargets } from "./helpers/touch-targets";
import { unifiedNavOn } from "./helpers/unified-nav";

// Quick create B (navigation reference `form()`): Invite someone, Note and QR code open in place from the phone Create sheet over their existing services (invitations, docs and
// CRM notes) and, for the QR code, entirely in the browser. Synthetic data only. Screenshots go to QC_SHOTS (default audit-shots/), never committed.
const expect = base.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce" });
test.skip(!unifiedNavOn, "the Create sheet rows ship with the unified menu");
const dir = process.env.QC_SHOTS ?? "audit-shots", headers = { origin };

async function audit(page: Page, name: string) {
  for (const mode of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    await page.evaluate((value) => { const root = document.documentElement; root.dataset.theme = value; root.classList.toggle("dark", value === "dark"); }, mode);
    await settleForAxe(page);
    expect.soft(await smallTouchTargets(page, { scope: "[role=dialog]", heightOnly: true }), `${name} ${mode} targets under 44px`).toEqual([]);
    const result = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect.soft(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), `${name} ${mode} axe`).toEqual([]);
    await page.screenshot({ path: `${dir}/${name}-390-${mode}.png` });
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.evaluate(() => { const root = document.documentElement; root.dataset.theme = "light"; root.classList.remove("dark"); });
}
const openCreate = async (page: Page, kind: string) => { await page.locator("[data-phone-create]").click(); await page.locator(`[data-create-kind="${kind}"]`).click(); };

test("Quick create: Invite someone, Note and QR code open in place and use their existing services", async ({ page }) => {
  test.setTimeout(300_000);
  await mkdir(dir, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const tenant = (await (await page.request.post("/api/workspaces", { headers, data: { name: "Grace Community Church", audience: "church" } })).json()).tenantId as string;
  const api = `/api/workspaces/${tenant}`;
  expect((await page.request.post(`${api}/contacts`, { headers, data: { name: "Daniel Grant" } })).ok()).toBe(true);
  await page.goto(`/workspaces/${tenant}/home`);

  // Invite someone: recorded, never delivered; the sheet says so and shows the link.
  await openCreate(page, "invite");
  const invite = page.getByRole("dialog");
  await expect(page).toHaveURL(/\/home/);
  await invite.getByLabel("Email address").fill("ruth.lane@example.invalid");
  await expect(invite.locator("[data-quick-context]")).toHaveText("Invite to Grace Community Church");
  await audit(page, "quick-invite");
  await invite.getByRole("button", { name: "Create invitation" }).click();
  await expect(invite.getByText("Invitation created for ruth.lane@example.invalid")).toBeVisible();
  await expect(invite.getByText("No email was sent. Share this link with them yourself.")).toBeVisible();
  await expect(invite.getByLabel("Invitation link")).toHaveValue(/^https?:\/\//);
  await audit(page, "quick-invite-done");
  await invite.getByRole("button", { name: "Done" }).click();
  await expect(invite).toBeHidden();
  expect(JSON.stringify(await (await page.request.get(`${api}/invitations`)).json())).toContain("ruth.lane@example.invalid");

  // Note on its own: a Doc with the title and the text.
  await openCreate(page, "note");
  const note = page.getByRole("dialog");
  await note.getByLabel("Title").fill("Team prayer notes");
  await note.getByLabel("Note", { exact: true }).fill("Pray for the youth night.\nBring the sound system.");
  await audit(page, "quick-note");
  await note.getByRole("button", { name: "Save note" }).click();
  await expect(note).toBeHidden();
  const docs = await (await page.request.get(`${api}/docs`)).json() as { docs?: { id: string; title: string }[]; items?: { id: string; title: string }[] };
  const doc = (docs.docs ?? docs.items ?? []).find((item) => item.title === "Team prayer notes");
  expect(doc).toBeTruthy();
  const detail = await (await page.request.get(`${api}/docs/${doc!.id}`)).json() as { pages: { id: string }[] };
  expect(JSON.stringify(await (await page.request.get(`${api}/docs/${doc!.id}/pages/${detail.pages[0].id}`)).json())).toContain("Bring the sound system.");

  // "Open full editor" saves what was typed once and opens that doc in the Docs editor.
  await openCreate(page, "note");
  const full = page.getByRole("dialog");
  await full.getByLabel("Title").fill("Sermon outline");
  await full.getByLabel("Note", { exact: true }).fill("Start with the parable.");
  await full.getByRole("button", { name: "Open full editor" }).click();
  await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Start with the parable.")).toBeVisible();
  const after = await (await page.request.get(`${api}/docs`)).json() as { docs?: { title: string }[]; items?: { title: string }[] };
  expect((after.docs ?? after.items ?? []).filter((item) => item.title === "Sermon outline")).toHaveLength(1);
  await page.goto(`/workspaces/${tenant}/home`);

  // Note linked to a person: a CRM note on that person.
  await openCreate(page, "note");
  const linked = page.getByRole("dialog");
  await linked.getByLabel("Title").fill("Met at the outreach");
  await linked.getByLabel("Note", { exact: true }).fill("Wants to join the Tuesday group.");
  await linked.getByRole("button", { name: "Choose", exact: true }).click();
  await page.getByRole("option", { name: "Daniel Grant" }).click();
  await linked.getByRole("button", { name: "Save note" }).click();
  await expect(linked).toBeHidden();
  const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await admin.connect();
  try {
    const { rows } = await admin.query<{ body: string; name: string }>("select n.body, c.name from crm_notes n join contacts c on c.id = n.contact_id where n.tenant_id = $1", [tenant]);
    expect(rows).toEqual([{ body: "Met at the outreach\n\nWants to join the Tuesday group.", name: "Daniel Grant" }]);
  } finally { await admin.end(); }

  // QR code: made in the browser for a public https link; anything else is refused; the PNG downloads.
  await openCreate(page, "qr");
  const qr = page.getByRole("dialog");
  await qr.getByLabel("Destination").fill("http://example.org");
  await qr.getByRole("button", { name: "Generate QR code" }).click();
  await expect(qr.getByText("Enter a public link that starts with https://.")).toBeVisible();
  await qr.getByLabel("Destination").fill("https://theharvestos.com");
  await qr.getByRole("button", { name: "Generate QR code" }).click();
  await expect(qr.getByRole("img", { name: "QR code for https://theharvestos.com/" })).toBeVisible();
  await audit(page, "quick-qr");
  const download = page.waitForEvent("download");
  await qr.getByRole("button", { name: "PNG" }).click();
  expect((await download).suggestedFilename()).toBe("qr-theharvestos.com.png");
});
