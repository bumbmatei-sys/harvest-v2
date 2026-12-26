// Typing in editors that hold a lot, local only: an emulated phone with a 4x slower processor, the built app and made-up content at or near each
// editor's limit. For each editor: seconds until it can be typed in, and the time from each key to the next paint (Event Timing, as INP counts it).
// Output: .next/analyze/editors.md.
//
//   npm run build && npx tsx --import ./scripts/server-only-node.mjs tests/perf/measure-editors.ts
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices } from "playwright";
import { startLocalApp } from "./local-app";

const app = await startLocalApp(Number(process.env.HARVEST_PERF_PORT ?? 3196));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }).catch(async (error) => { await app.close(); throw error; });
async function stop(code: number) { await browser.close(); await app.close(); process.exit(code); }
const sentence = "A made-up sentence about the Sunday gathering, the volunteers and what comes next for the whole ministry. ";
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const rich = (paragraphs: number) => ({ type: "doc" as const, content: Array.from({ length: paragraphs }, (_, i) => paragraph(`${i + 1}. ${sentence}${sentence}`)) });

try {
  const { database, ownerId, tenantId } = app;
  const { createDoc } = await import("../../src/server/docs");
  const { createCatalogItem } = await import("../../src/server/free-catalog");
  const { writeCampaign } = await import("../../src/server/newsletter-campaigns/campaigns");
  const { getBioPage, saveBioDraft } = await import("../../src/server/link-in-bio");
  const { blankDocument } = await import("../../src/lib/email/templates");
  const { emptyBioDefinition } = await import("../../src/lib/link-in-bio");

  const made: { name: string; path?: string; open?: string; note: string }[] = [];
  const attempt = async (name: string, note: string, build: () => Promise<string>, open?: string) => {
    try { made.push({ name, note, path: await build(), open }); } catch (error) { made.push({ name, note: `could not be made: ${(error as Error).message.replace(/\s+/g, " ").slice(0, 400)}` }); }
  };
  await attempt("Doc", "1,500 paragraphs", async () => {
    const doc = await createDoc(database.db, ownerId, tenantId, { title: "A very long document" }) as { id: string };
    await database.admin.query("update doc_pages set content = $1 where doc_id = $2", [JSON.stringify(rich(1_500)), doc.id]);
    return `/workspaces/${tenantId}/docs/${doc.id}`;
  });
  await attempt("Course lesson", "30 lessons, 100 paragraphs each", async () => {
    const course = await createCatalogItem(database.db, ownerId, tenantId, { kind: "course", title: "A long course", slug: "a-long-course", summary: "", visibility: "unlisted",
      lessons: Array.from({ length: 30 }, (_, i) => ({ title: `Lesson ${i + 1}`, published: true, body: rich(100) })) });
    return `/workspaces/${tenantId}/products/${course.id}`;
  }, "Lesson 1");
  await attempt("Newsletter", "45 text parts (the limit is 50 parts)", async () => {
    const campaign = await writeCampaign(database.db, ownerId, tenantId, { name: "A long newsletter", subject: "A long newsletter", selection: { listIds: [], segmentIds: [] },
      content: (() => { const blank = blankDocument(); const [head, body, foot] = blank.blocks;
        return { ...blank, blocks: [head, ...Array.from({ length: 45 }, (_, i) => ({ ...body, id: `text-${i}`, doc: rich(4) }) as never), foot] }; })() }) as { id: string };
    return `/workspaces/${tenantId}/newsletter/campaigns/${campaign.id}`;
  }, "A made-up sentence");
  await attempt("Public page", "20 text blocks (the limit)", async () => {
    const view = await getBioPage(database.db, ownerId, tenantId) as unknown as { version?: number };
    await saveBioDraft(database.db, ownerId, tenantId, { version: view.version ?? 0, ...(!view.version ? { handle: `perf-${randomUUID().slice(0, 8)}` } : {}),
      definition: { ...emptyBioDefinition("Grace Community Church"), blocks: Array.from({ length: 20 }, (_, i) => ({ type: "text", id: `text${String(i).padStart(4, "0")}`, hidden: false, tab: "home", title: `Block ${i + 1}`, body: sentence.repeat(5) })) } });
    return `/workspaces/${tenantId}/link-in-bio`;
  }, "A made-up sentence");

  const first = await browser.newContext({ baseURL: app.base });
  await first.request.post("/api/qa/sign-in", { headers: { origin: app.base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, data: { email: app.email } });
  const state = await first.storageState();
  await first.close();

  const lines = ["| Editor | Content | Ready to type, s | Keys | Key to paint p75 ms | p95 ms | worst ms |", "|---|---|---|---|---|---|---|"];
  for (const item of made) {
    if (!item.path) { lines.push(`| ${item.name} | ${item.note} | – | – | – | – | – |`); continue; }
    const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: app.base, storageState: state, serviceWorkers: "block" });
    await context.addInitScript("globalThis.__name = (value) => value;");
    await context.addInitScript(() => {
      const keys: number[] = [];
      Object.assign(window, { __keys: keys });
      new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.name === "keydown" || e.name === "input") keys.push(e.duration); }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
    });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    try {
      const started = Date.now();
      await page.goto(item.path, { waitUntil: "load", timeout: 120_000 });
      await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined);
      if (item.open) await (item.open.startsWith("[") ? page.locator(item.open) : page.getByText(item.open, { exact: item.open === "Lesson 1" })).first().click({ timeout: 30_000, position: { x: 8, y: 8 } });
      const field = page.locator('.ProseMirror[contenteditable="true"], [contenteditable="true"], textarea:not([readonly]), [role="textbox"]').filter({ visible: true }).first();
      await field.click({ timeout: 60_000, position: { x: 20, y: 10 } });
      const ready = (Date.now() - started) / 1000;
      await page.evaluate(() => { (window as unknown as { __keys: number[] }).__keys.length = 0; });
      const text = "typing a few more words here ";
      await page.keyboard.type(text, { delay: 150 });
      await page.waitForTimeout(1_000);
      const keys = (await page.evaluate(() => (window as unknown as { __keys: number[] }).__keys)).sort((a, b) => a - b);
      const at = (share: number) => keys.length ? Math.round(keys[Math.min(keys.length - 1, Math.ceil(share * keys.length) - 1)]) : "under 16";
      lines.push(`| ${item.name} | ${item.note} | ${ready.toFixed(1)} | ${text.length} | ${at(0.75)} | ${at(0.95)} | ${at(1)} |`);
    } catch (error) {
      await page.screenshot({ path: join(process.cwd(), ".next", "analyze", `editor-${item.name.replace(/ /g, "-")}.png`) }).catch(() => undefined);
      lines.push(`| ${item.name} | ${item.note} | could not type: ${(error as Error).message.split("\n")[0].slice(0, 120)} | | | | |`);
    }
    console.log(lines.at(-1));
    await context.close();
  }
  mkdirSync(join(process.cwd(), ".next", "analyze"), { recursive: true });
  writeFileSync(join(process.cwd(), ".next", "analyze", "editors.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(1);
}
