import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Client } from "pg";
import { expect as baseExpect, test } from "./helpers/test";
import { origin, signIn } from "./helpers/session";

// A planner without the Files right removes a part that carries somebody else's file and presses Undo: the part comes back without the file, is said so,
// and everything after it saves.
const expect = baseExpect.configure({ timeout: 30_000 });
test.use({ actionTimeout: 30_000, navigationTimeout: 120_000, reducedMotion: "reduce", viewport: { width: 390, height: 844 } });

test("Undo after removing a part with a file the planner may not open keeps the part and the saving", async ({ page: owner, browser }) => {
  test.setTimeout(600_000);
  await signIn(owner, `undo-owner-${randomUUID()}@example.invalid`);
  const made = await (await owner.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json() as { tenantId: string };
  const tenant = made.tenantId, services = `/api/workspaces/${tenant}/services`;
  const context = await browser.newContext({ baseURL: origin, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  try {
    const planner = await context.newPage();
    const email = await signIn(planner, `undo-planner-${randomUUID()}@example.invalid`);
    for (const role of ["member", "collaborator"]) {
      const response = await owner.request.put(`/api/workspaces/${tenant}/members`, { headers: { origin }, data: { email, role, ...(role === "collaborator" ? { grants: { volunteers: "manage" } } : {}) } });
      expect(response.ok(), await response.text()).toBe(true);
    }
    const ownerId = ((await (await owner.request.get("/api/auth/get-session")).json()) as { user: { id: string } }).user.id;
    const fileId = randomUUID();
    const admin = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
    await admin.connect();
    try { await admin.query(`insert into files(id,tenant_id,owner_id,key,name,mime,size,checksum,status) values($1,$2,$3,'workspaces/'||$2::uuid::text||'/files/'||$1::uuid::text,'sheet.pdf','application/pdf',8,repeat('a',64),'ready')`, [fileId, tenant, ownerId]); }
    finally { await admin.end(); }
    const startsAt = "2027-02-07T09:00:00.000Z", id = ((await (await owner.request.post(services, { headers: { origin }, data: { title: "Sunday service", startsAt, from: null } })).json()) as { id: string }).id;
    const part = { kind: "song", title: "Amazing grace", minutes: 5, who: "", roleId: null, songKey: null, note: "", noteShared: false, fileId };
    expect((await owner.request.put(`${services}/${id}`, { headers: { origin }, data: { version: 1, title: "Sunday service", startsAt, arriveMinutes: 45, parts: [part] } })).ok()).toBe(true);
    const stored = async () => ((await (await owner.request.get(`${services}/${id}`)).json()) as { service: { parts: { title: string; fileId: string | null }[] } }).service.parts.map((one) => [one.title, one.fileId]);

    await planner.goto(`/workspaces/${tenant}/services/${id}`);
    await planner.waitForLoadState("networkidle");
    await planner.locator("[data-service-part]").first().getByRole("button").first().click();
    await planner.locator("[data-service-part-drawer]").getByRole("button", { name: "Remove", exact: true }).click();
    await expect.poll(stored).toEqual([]);
    // The part's window is opened while the save that brings it back is on its way.
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await planner.route(/\/services\/[^/]+$/, async (route) => { if (route.request().method() === "PUT") await held; await route.continue(); });
    await planner.getByRole("button", { name: "Undo" }).click();
    await planner.locator("[data-service-part]").first().getByRole("button").first().click();
    const open = planner.locator("[data-service-part-drawer]");
    await expect(open).toContainText("sheet.pdf");
    release();
    await expect(open).not.toContainText("sheet.pdf");
    await planner.keyboard.press("Escape");
    await expect(open).toHaveCount(0);
    await expect(planner.getByText("sheet.pdf could not be put back. Ask someone who can open it to attach it again.")).toBeVisible();
    await expect.poll(stored).toEqual([["Amazing grace", null]]);

    await planner.locator("[data-service-add]").click();
    const drawer = planner.locator("[data-service-part-drawer]");
    await drawer.getByRole("textbox", { name: "Title" }).fill("Welcome");
    await drawer.getByRole("button", { name: "Add to the service" }).click();
    await expect.poll(stored).toEqual([["Amazing grace", null], ["Welcome", null]]);
    await expect(planner.getByText("File not found.")).toHaveCount(0);
  } finally { await context.close(); }
});

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/5ncLrgAAAABJRU5ErkJggg==", "base64");

// The same for a Docs cover: a refused cover is named and left out, and the words typed with it are saved.
test("a refused cover does not hold the words back", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page, `cover-${randomUUID()}@example.invalid`);
  const tenant = ((await (await page.request.post("/api/workspaces", { headers: { origin }, data: { name: "Hope Church", audience: "church" } })).json()) as { tenantId: string }).tenantId;
  const api = `/api/workspaces/${tenant}/docs`;
  const doc = (await (await page.request.post(api, { headers: { origin }, data: { title: "Sunday plan" } })).json()) as { id: string };
  // What the browser sends as the cover is swapped for an id the server refuses, as a file the writer may not open is.
  await page.route(/\/docs\/[^/]+\/pages\/[^/]+$/, async (route) => {
    const body = route.request().method() === "PATCH" ? route.request().postDataJSON() as { style?: { coverFileId?: string } } : null;
    if (!body?.style?.coverFileId) return route.fallback();
    await route.continue({ postData: JSON.stringify({ ...body, style: { ...body.style, coverFileId: randomUUID() } }) });
  });

  await page.goto(`/workspaces/${tenant}/docs/${doc.id}`);
  await page.getByRole("navigation", { name: "Page tools" }).getByRole("button", { name: "Page styles" }).click();
  const styles = page.getByRole("complementary", { name: "Page styles" });
  await styles.getByRole("switch", { name: /cover/i }).click();
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("Words that must be kept.");
  await styles.getByRole("button", { name: "Choose cover image" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("dialog").getByRole("button", { name: "Upload a picture" }).first().click();
  await (await chooser).setFiles({ name: "hill.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("hill.png could not be used as the cover. Ask someone who can open it to choose it again.")).toBeVisible();
  const pageId = ((await (await page.request.get(`${api}/${doc.id}`)).json()) as { pages: { id: string }[] }).pages[0]!.id;
  await expect.poll(async () => JSON.stringify(await (await page.request.get(`${api}/${doc.id}/pages/${pageId}`)).json())).toContain("Words that must be kept.");
  await expect(page.locator("[data-save-state]")).toHaveAttribute("data-save-state", "saved");
});
