// U01-10 lab measurements, local only: a production build on a phone viewport with a 4x slower processor and a slow 4G network.
//
//   npm run build && npm run perf:vitals
//
// For each screen, as the demo ministry's owner: a cold load (no HTTP cache) with time to first byte, LCP and CLS; the frames of one
// scroll to the bottom; and, warm, the time from a tap on a bottom tab to the next paint (Event Timing, as INP counts it) and to the new
// screen's address. These are lab numbers on synthetic data with a local database: not field data, and no substitute for a real phone.
// Output: .next/analyze/vitals.json and vitals.md.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium, devices, type Page } from "playwright";
import { startLocalApp } from "./local-app";

const port = Number(process.env.HARVEST_PERF_PORT ?? 3192), runs = Number(process.env.HARVEST_PERF_RUNS ?? 3);
const out = join(process.cwd(), ".next", "analyze");
// Lighthouse's "slow 4G" and 4x processor slow-down.
const network = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };
const cpuRate = 4;

const app = await startLocalApp(port);
// A browser that cannot start must not leave the app server running.
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }).catch(async (error) => { await app.close(); throw error; });

async function phone(storageState?: Awaited<ReturnType<Awaited<ReturnType<typeof browser.newContext>>["storageState"]>>) {
  const context = await browser.newContext({ ...devices["Pixel 7"], baseURL: app.base, storageState, serviceWorkers: "block" });
  // tsx marks function names with a helper that does not exist inside the page; given as text so it is not rewritten itself.
  await context.addInitScript("globalThis.__name = (value) => value;");
  // Collected from the first moment of every document.
  await context.addInitScript(() => {
    const seen = { lcp: 0, content: 0, ready: 0, cls: 0, events: [] as number[], lcpElement: "", shifted: "" };
    // Names an element by its tag, test id or classes: enough to find it in the code, and no page text.
    const name = (node?: Node | null) => node instanceof Element
      ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}${[...node.attributes].filter((a) => a.name.startsWith("data-")).slice(0, 2).map((a) => `[${a.name}]`).join("")} .${[...node.classList].slice(0, 4).join(".")}` : "";
    let largestShift = 0;
    Object.assign(window, { __vitals: seen });
    new PerformanceObserver((list) => { for (const entry of list.getEntries() as unknown as { startTime: number; element?: Element }[]) { seen.lcp = entry.startTime; seen.lcpElement = name(entry.element);
      // The glass material's own picture arrives after the scripts and is larger than any text; `content` is the largest paint without it.
      if (!entry.element?.classList.contains("lg-glass")) seen.content = entry.startTime; } }).observe({ type: "largest-contentful-paint", buffered: true });
    // When the controls answer: React has attached to a control of the bottom bar or the page.
    const poll = () => {
      const control = document.querySelector("[data-phone-dock] button, [data-phone-tabs] button, #main-content button, main button");
      if (control && Object.keys(control).some((key) => key.startsWith("__reactProps"))) seen.ready = performance.now();
      else requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean; sources?: { node?: Node }[] }[]) {
        if (entry.hadRecentInput) continue;
        seen.cls += entry.value;
        if (entry.value > largestShift) { largestShift = entry.value; seen.shifted = name(entry.sources?.[0]?.node); }
      }
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as unknown as { interactionId?: number; duration: number }[]) if (entry.interactionId) seen.events.push(entry.duration);
    }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send("Network.enable");
  await session.send("Network.emulateNetworkConditions", network);
  await session.send("Emulation.setCPUThrottlingRate", { rate: cpuRate });
  return { context, page, session };
}
const vitals = (page: Page) => page.evaluate(() => (window as unknown as { __vitals: { lcp: number; content: number; ready: number; cls: number; events: number[]; lcpElement: string; shifted: string } }).__vitals);
const settle = async (page: Page) => { await page.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined); await page.waitForTimeout(1_000); };
const percentile = (values: number[], share: number) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(share * sorted.length) - 1)]);
};
const median = (values: number[]) => percentile(values, 0.5) ?? 0;

async function stop(code: number) {
  await browser.close();
  await app.close();
  process.exit(code);
}
try {
  // The account has finished (skipped) first-run setup, so the free app's home opens instead of the setup steps.
  await app.database.admin.query("insert into user_profiles (user_id, onboarding_skipped_at) values ($1, now()) on conflict (user_id) do update set onboarding_skipped_at = now()", [app.ownerId]);
  const first = await browser.newContext({ baseURL: app.base });
  const signed = await first.request.post("/api/qa/sign-in", { headers: { origin: app.base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, data: { email: app.email } });
  if (signed.status() !== 204) throw new Error(`sign-in failed: ${signed.status()}\n${app.log()}`);
  const state = await first.storageState();
  await first.close();

  const [community] = (await app.database.admin.query<{ slug: string }>("select slug from communities where tenant_id=$1 order by created_at, id limit 1", [app.tenantId])).rows;
  const ministry = (path: string) => `/workspaces/${app.tenantId}/${path}`;
  // The twelve screens a ministry owner and a member use most (there is no usage data yet; this is a judgement from the phone's own tabs).
  const screens: [string, string][] = [["Home", ministry("home")], ["People", ministry("crm/people")], ["Giving", ministry("giving/fundraising")],
    ["Campaigns", ministry("campaigns")], ["Calendar", ministry("calendar")], ["Social", ministry("social/dashboard")], ["Newsletter", ministry("newsletter/dashboard")],
    ["Store", ministry("store")], ["Tasks", ministry("crm/tasks")], ["Communities", ministry("communities")],
    ["Community feed", `/communities/${community.slug}/forum`], ["Free app home", "/account/welcome"],
    // Added for the testing before main (26 Dec): money, documents, events, inbox, files and settings.
    ["Gifts", ministry("giving/gifts")], ["Givers", ministry("giving/donors")], ["Finance", ministry("giving/ledger")], ["Docs", ministry("docs")],
    ["Events", ministry("events")], ["Inbox", ministry("social/inbox")], ["Files", ministry("files")], ["Settings", ministry("settings")]];

  const results = [];
  for (const [name, path] of screens.filter(([n]) => !process.env.PERF_ONLY || process.env.PERF_ONLY.split(",").includes(n))) {
    const loads: { ttfb: number; content: number; ready: number; lcp: number; cls: number; kb: number; lcpElement: string; shifted: string }[] = [];
    let frames: number[] = [], status = 0, landed = path, scrolled = 0;
    for (let run = 0; run < runs; run++) {
      const { context, page, session } = await phone(state);
      let bytes = 0;
      session.on("Network.loadingFinished", (event) => { bytes += event.encodedDataLength; });
      const response = await page.goto(path, { waitUntil: "load", timeout: 90_000 });
      status = response?.status() ?? 0;
      await settle(page);
      landed = new URL(page.url()).pathname;
      const measured = await vitals(page);
      const ttfb = await page.evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).responseStart);
      loads.push({ ttfb, content: measured.content, ready: measured.ready, lcp: measured.lcp, cls: measured.cls, kb: bytes / 1024, lcpElement: measured.lcpElement, shifted: measured.shifted });
      if (run === 0) {
        // One finger scroll to the bottom, recording the time between frames.
        const distance = await page.evaluate(() => {
          const main = document.querySelector("#main-content") ?? document.scrollingElement!;
          const scroller = main.scrollHeight > main.clientHeight + 1 ? main : document.scrollingElement!;
          const gaps: number[] = []; let last = performance.now();
          const tick = (now: number) => { gaps.push(now - last); last = now; requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
          Object.assign(window, { __frames: gaps });
          return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        });
        if (distance > 0) {
          const { width, height } = page.viewportSize()!;
          await session.send("Input.synthesizeScrollGesture", { x: Math.round(width / 2), y: Math.round(height / 2), yDistance: -Math.min(distance, 3_000), speed: 1_200, gestureSourceType: "touch" });
          frames = (await page.evaluate(() => (window as unknown as { __frames: number[] }).__frames)).slice(1);
          scrolled = Math.min(distance, 3_000);
        }
      }
      await context.close();
    }
    results.push({ name, path: path.replace(app.tenantId, "[tenantId]").replace(`/${community.slug}/`, "/[slug]/"), status,
      redirected: landed === path ? null : landed.replace(app.tenantId, "[tenantId]"),
      ttfbMs: median(loads.map((l) => l.ttfb)), lcpMs: median(loads.map((l) => l.lcp)), contentMs: median(loads.map((l) => l.content)), readyMs: median(loads.map((l) => l.ready)), cls: Math.max(...loads.map((l) => l.cls)), transferKb: median(loads.map((l) => l.kb)),
      lcpElement: loads[loads.length - 1].lcpElement, shifted: loads[loads.length - 1].shifted, scrolledPx: scrolled, frameP95Ms: percentile(frames, 0.95), slowFrameShare: frames.length ? Math.round((frames.filter((gap) => gap > 25).length / frames.length) * 100) : null });
    console.log(name, JSON.stringify(results[results.length - 1]));
  }

  // Warm feedback: every bottom tab opened once, then tapped in turn.
  const { context, page } = await phone(state);
  await page.goto(ministry("home"));
  await settle(page);
  const tabs = page.locator("[data-phone-tabs] a, [data-phone-dock] a");
  const hrefs = [...new Set(await tabs.evaluateAll((links) => links.filter((link) => (link as HTMLElement).offsetParent).map((link) => link.getAttribute("href")!)))];
  const changes: number[] = [];
  for (let round = 0; round < 4; round++) for (const href of hrefs) {
    if (new URL(page.url()).pathname === href) continue;
    const link = page.locator(`[data-phone-tabs] a[href="${href}"], [data-phone-dock] a[href="${href}"]`).first();
    if (!await link.isVisible()) continue;
    const started = Date.now();
    await link.tap();
    await page.waitForURL((url) => url.pathname.startsWith(href), { timeout: 60_000 });
    if (round > 0) changes.push(Date.now() - started);
    await settle(page);
  }
  const taps = (await vitals(page)).events;
  await context.close();
  const feedback = { tabs: hrefs.length, taps: taps.length, nextPaintP75Ms: percentile(taps, 0.75), nextPaintP95Ms: percentile(taps, 0.95),
    changes: changes.length, addressChangeP75Ms: percentile(changes, 0.75), addressChangeP95Ms: percentile(changes, 0.95) };
  console.log("tab taps", JSON.stringify(feedback));

  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"]).toString().trim();
  const measuredAt = new Date().toISOString();
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "vitals.json"), JSON.stringify({ measuredAt, commit, runs, cpuRate, network, device: "Pixel 7", screens: results, feedback }, null, 2));
  const lines = [`Commit ${commit}, ${measuredAt}. Pixel 7, processor ${cpuRate}x slower, ${network.latency} ms latency, 1.6 Mbps down. Median of ${runs} cold loads. Targets: LCP < 2500 ms, CLS < 0.1.`, "",
    "| Screen | TTFB ms | LCP ms | without the glass picture | controls answer ms | CLS | kB | Scroll: frame p95 ms | frames over 25 ms |", "|---|---|---|---|---|---|---|---|---|",
    ...results.map((r) => `| ${r.name}${r.status !== 200 ? ` (${r.status})` : ""}${r.redirected ? ` → \`${r.redirected}\`` : ""} | ${r.ttfbMs} | ${r.lcpMs} | ${r.contentMs} | ${r.readyMs} | ${r.cls.toFixed(3)} | ${r.transferKb} | ${r.frameP95Ms ?? "–"} | ${r.slowFrameShare === null ? "–" : `${r.slowFrameShare}%`} |`), "",
    `Warm bottom-tab taps (${feedback.taps} taps): next paint p75 ${feedback.nextPaintP75Ms ?? "< 16"} ms, p95 ${feedback.nextPaintP95Ms ?? "< 16"} ms; new address p75 ${feedback.addressChangeP75Ms} ms, p95 ${feedback.addressChangeP95Ms} ms (${feedback.changes} changes). Targets: warm feedback p95 < 100 ms, INP about 200 ms.`];
  for (const r of results) if (r.lcpMs >= 2_500 || r.cls >= 0.1) lines.push("", `${r.name} misses a target. Largest paint: \`${r.lcpElement}\`. Largest shift: \`${r.shifted || "none"}\`.`);
  writeFileSync(join(out, "vitals.md"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
  await stop(0);
} catch (error) {
  console.error(error);
  await stop(1);
}
