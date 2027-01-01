import { createHash, randomUUID, createHmac } from "node:crypto";
import { Client } from "pg";
import { mkdir, readFile } from "node:fs/promises";
import { expect, test, type Page } from "./helpers/test";
import AxeBuilder from "@axe-core/playwright";
import { startMinistry } from "./helpers/ministry";
import { origin, ownAddress } from "./helpers/session";
async function signIn(page: Page, email: string) {
  // Authenticate through the real OTP API; the foundation spec covers login UI.
  // This also avoids clicking an unhydrated sign-in form in a fresh context.
  await ownAddress(page);
  const sent = await page.request.post(`${origin}/api/auth/email-otp/send-verification-otp`, {
    headers: { origin }, data: { email, type: "sign-in" },
  });
  expect(sent.status()).toBe(200);
  let code = "";
  await expect.poll(async () => {
    const lines = (await readFile(process.env.HARVEST_E2E_MAILBOX!, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
    const mail = lines.map((line) => JSON.parse(line)).find((message) => message.to === email);
    code = mail?.text.match(/\b\d{6}\b/)?.[0] ?? ""; return code.length;
  }).toBe(6);
  const signedIn = await page.request.post(`${origin}/api/auth/sign-in/email-otp`, { headers: { origin }, data: { email, otp: code } });
  expect(signedIn.status()).toBe(200);
  // The landing rule decides where the new session goes (a ministry, or the free Home); it just must not be sign-in.
  await page.goto(`${origin}/`);
  await expect(page).not.toHaveURL(/\/sign-in/);
}
test("workspace upload → progress → verified file → private download; public quarantine and isolation", async ({ page, browser, request }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const capture = (name: string) => page.screenshot({ path: `docs/screenshots/pr02/${name}.png`, fullPage: true,
    style: "nextjs-portal { visibility: hidden !important; }",
  });
  await mkdir("docs/screenshots/pr02", { recursive: true });
  await signIn(page, `files-${randomUUID()}@example.test`);
  await startMinistry(page, "Harvest files workspace");
  const tenantId = page.url().match(/workspaces\/([^/]+)/)![1];
  await page.goto(`/workspaces/${tenantId}/files`);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toBeVisible({ timeout: 30_000 });
  const base = `/api/workspaces/${tenantId}/files`;
  await expect(page.getByText("No files yet", { exact: false })).toBeVisible();
  await capture("01-empty");
  // The upload form lives in a dialog on the unified Files screen.
  const openUpload = async () => { await page.getByRole("button", { name: "Upload", exact: true }).click(); await expect(page.getByRole("dialog", { name: "Upload a file" })).toBeVisible(); };
  const closeUpload = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };
  const payload = Buffer.from("Harvest files browser upload\n".repeat(10_000));
  const metadata = { name: "workspace-notes.txt", mime: "text/plain", size: payload.length, checksum: createHash("sha256").update(payload).digest("hex") };
  const unknownFile = randomUUID();
  for (const [method, url] of [["GET", base], ["POST", base], ["POST", `${base}/${unknownFile}/confirm`], ["GET", `${base}/${unknownFile}/download`]]) {
    expect((await request.fetch(url, { method, headers: { origin }, ...(method === "POST" ? { data: metadata } : {}) })).status()).toBe(401);
  }
  for (const url of [base, `${base}/${unknownFile}/confirm`]) {
    expect((await page.request.post(url, { headers: { origin: "https://untrusted.example.test" }, data: metadata })).status()).toBe(403);
  }
  for (const change of [{ mime: "text/html" }, { size: 10 * 1024 * 1024 + 1 }, { key: "injected" }, { ownerId: "injected" }, { status: "ready" }]) {
    expect((await page.request.post(base, { headers: { origin }, data: { ...metadata, ...change } })).status()).toBe(400);
  }
  let releaseConfirm!: () => void;
  const holdConfirm = new Promise<void>((resolve) => { releaseConfirm = resolve; });
  await page.route("**/files/*/confirm", async (route) => { await holdConfirm; await route.continue(); }, { times: 1 });
  await openUpload();
  await page.getByLabel("Choose file").setInputFiles({ name: metadata.name, mimeType: metadata.mime, buffer: payload });
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  await expect(page.getByRole("progressbar", { name: "Upload progress" })).toHaveAttribute("aria-valuenow", "100");
  await capture("02-progress");
  releaseConfirm();
  await expect(page.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible();
  await closeUpload();
  const row = page.getByRole("row").filter({ hasText: metadata.name });
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  await expect(row.getByRole("link", { name: /Public link/ })).toHaveCount(0);
  await page.reload();
  await expect(row.getByText("Ready", { exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await capture("03-ready");
  const downloadPromise = page.waitForEvent("download");
  await row.getByRole("button", { name: `Download ${metadata.name}` }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe(metadata.name);
  expect(await readFile((await download.path())!)).toEqual(payload);
  const fileId = (await (await page.request.get(base)).json())[0].id;
  expect((await request.get(`${base}/${fileId}/download`)).status()).toBe(401);
  expect((await request.get(`/api/files/public/${tenantId}/${fileId}`)).status()).toBe(404);
  await openUpload();
  await page.getByLabel("Visibility", { exact: true }).selectOption("public");
  await page.getByLabel("Choose file").setInputFiles({ name: "public-notes.txt", mimeType: "text/plain", buffer: Buffer.from("harvest-scan:infected") });
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "File quarantined" })).toBeVisible();
  await closeUpload();
  const publicRow = page.getByRole("row").filter({ hasText: "public-notes.txt" });
  await expect(publicRow.getByText("Quarantined", { exact: true })).toBeVisible();
  await expect(publicRow.getByRole("button", { name: /Download/ })).toHaveCount(0);
  await expect(publicRow.getByRole("link", { name: /Public link/ })).toHaveCount(0);
  await capture("04-quarantined");
  // Held while being checked, then blocked by the scanner's signed answer.
  await openUpload();
  await page.getByLabel("Choose file").setInputFiles({ name: "held-notes.txt", mimeType: "text/plain", buffer: Buffer.from("harvest-scan:silent held notes") });
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "It is being checked." })).toBeVisible();
  await closeUpload();
  const heldRow = page.getByRole("row").filter({ hasText: "held-notes.txt" });
  await expect(heldRow.getByText("Being checked", { exact: true })).toBeVisible();
  await expect(heldRow.getByRole("button", { name: /Download/ })).toHaveCount(0);
  await capture("04b-being-checked");
  const db = new Client({ connectionString: await readFile(`${process.env.HARVEST_E2E_MAILBOX}.admin`, "utf8") });
  await db.connect();
  const { rows: [{ key, checksum }] } = await db.query("select key, checksum from files where tenant_id=$1 and name='held-notes.txt'", [tenantId]);
  await db.end();
  const serverEnv = JSON.parse(await readFile(`${process.env.HARVEST_E2E_MAILBOX}.server-env`, "utf8")) as Record<string, string>;
  const body = JSON.stringify({ key, checksum, verdict: "infected", receipt: randomUUID(), at: Date.now() });
  const signature = createHmac("sha256", createHmac("sha256", serverEnv.BETTER_AUTH_SECRET).update("file-scan-answer").digest()).update(body).digest("hex");
  const send = (sign: string) => request.post("/api/files/scan-answer", { headers: { "content-type": "application/json", "x-scan-signature": sign }, data: body });
  expect((await send("0".repeat(64))).status()).toBe(401);
  expect((await send(signature)).status()).toBe(204);
  expect((await send(signature)).status()).toBe(204);
  await page.reload();
  await expect(heldRow.getByText("Quarantined", { exact: true })).toBeVisible();
  const publicFile = (await (await page.request.get(base)).json()).find((file: { name: string }) => file.name === "public-notes.txt");
  expect((await request.get(`/api/files/public/${tenantId}/${publicFile.id}`)).status()).toBe(404);
  await openUpload();
  await page.getByLabel("Choose file").setInputFiles({ name: "unsafe.html", mimeType: "text/html", buffer: Buffer.from("<script>bad()</script>") });
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Choose a JPG, PNG, WebP, PDF or text" })).toBeVisible();
  // A real PDF handed over with no usable type or name ending (as a phone can) is taken.
  await page.getByLabel("Choose file").setInputFiles({ name: "scan", mimeType: "application/octet-stream", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await page.getByRole("button", { name: "Upload file", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /File uploaded/ })).toBeVisible();
  await capture("05-validation");
  await closeUpload();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await capture("06-mobile");
  const other = await browser.newContext();
  try {
    const otherPage = await other.newPage();
    await signIn(otherPage, `files-other-${randomUUID()}@example.test`);
    const foreignWorkspace = await otherPage.request.post("/api/workspaces", { headers: { origin }, data: { audience: "church", name: "Other workspace" } });
    expect(foreignWorkspace.status()).toBe(201);
    const foreignTenant = (await foreignWorkspace.json()).tenantId;
    expect((await otherPage.request.get(base)).status()).toBe(403);
    expect((await otherPage.request.post(base, { headers: { origin }, data: metadata })).status()).toBe(403);
    expect((await otherPage.request.post(`${base}/${fileId}/confirm`, { headers: { origin } })).status()).toBe(403);
    expect((await otherPage.request.get(`${base}/${fileId}/download`)).status()).toBe(403);
    expect((await page.request.get(`/api/workspaces/${foreignTenant}/files/${fileId}/download`)).status()).toBe(403);
    const foreignPage = await otherPage.goto(`/workspaces/${tenantId}/files`);
    expect(foreignPage?.status()).toBe(404);
    await expect(otherPage.getByText(metadata.name)).toHaveCount(0);
  } finally { await other.close(); }
  expect(errors).toEqual([]);
});

test("a failed upload's Try again goes away when the file or the visibility changes", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, `files-retry-${randomUUID()}@example.test`);
  await startMinistry(page, "Harvest retry workspace");
  const tenantId = page.url().match(/workspaces\/([^/]+)/)![1];
  await page.goto(`/workspaces/${tenantId}/files`);
  await expect(page.getByRole("heading", { name: "Files", exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Upload", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Upload a file" }), again = dialog.getByRole("button", { name: "Try again" });
  const choose = (name: string) => dialog.getByLabel("Choose file").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(`synthetic ${name}`) });
  const send = () => dialog.getByRole("button", { name: "Upload file", exact: true }).click();
  const slot = `**/api/workspaces/${tenantId}/files`;
  const failing = () => page.route(slot, (route) => route.request().method() === "POST" ? route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Uploads are paused." }) }) : route.fallback());

  await failing();
  await dialog.getByLabel("Visibility", { exact: true }).selectOption("public");
  await choose("wrong.txt");
  await send();
  await expect(again).toBeVisible();
  await dialog.getByLabel("Visibility", { exact: true }).selectOption("private");
  await expect(again).toHaveCount(0);
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await send();
  await expect(again).toBeVisible();
  await choose("right.txt");
  await expect(again).toHaveCount(0);
  await page.unroute(slot);
  await send();
  await expect(dialog.getByRole("status").filter({ hasText: "File uploaded and ready." })).toBeVisible();
  const stored = await (await page.request.get(`/api/workspaces/${tenantId}/files`)).json() as { name: string; visibility: string }[];
  expect(stored.map(({ name, visibility }) => ({ name, visibility }))).toEqual([{ name: "right.txt", visibility: "private" }]);
});
