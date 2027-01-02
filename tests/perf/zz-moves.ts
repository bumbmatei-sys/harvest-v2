import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices, type Locator, type Page } from "playwright";
import { startLocalApp } from "./local-app";
const port = 3192, probe = 3193, OUT = process.env.ZZ_OUT!; mkdirSync(OUT, { recursive: true });
process.env.HARVEST_PERF_BIG = "1";
const app = await startLocalApp(port, { HARVEST_PERF_PROBE_PORT: String(probe), NODE_OPTIONS: "--import ./tests/perf/zz-probe.mjs" });
const { database: { admin }, tenantId: T, ownerId, base } = app; const q = async (t: string, v: unknown[] = []) => (await admin.query(t, v)).rows;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const profiles: Record<string, { cpu: number; net: any }> = { normal: { cpu: 2, net: { offline: false, latency: 60, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 } }, slow: { cpu: 4, net: { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 } } };
try {
  await q("insert into user_profiles (user_id, onboarding_skipped_at) values ($1, now()) on conflict (user_id) do update set onboarding_skipped_at = now()", [ownerId]);
  await q("update events set status='published', published_at=now() where tenant_id=$1 and title like 'Big event %'", [T]);
  const signed = await fetch(`${base}/api/qa/sign-in`, { method: "POST", headers: { origin: base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, body: JSON.stringify({ email: app.email }) });
  const cookies = signed.headers.getSetCookie().map((c) => { const [nv] = c.split(";"), i = nv.indexOf("="); return { name: nv.slice(0, i), value: decodeURIComponent(nv.slice(i + 1)), url: base }; });
  const ck = cookies.map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join("; "), H = { cookie: ck, origin: base, "content-type": "application/json" }, W = `/workspaces/${T}`, A = `${base}/api${W}`;
  const api = async (m: string, p: string, d: unknown) => { const r = await fetch(A + p, { method: m, headers: { ...H, "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(d) }); const t = await r.text(); if (!r.ok) console.log("api", p, r.status, t.slice(0, 160)); try { return JSON.parse(t); } catch { return {}; } };
  await api("POST", "/blog/posts", {}); const post = await api("POST", "/blog/posts", {}); await api("PUT", `/blog/posts/${post.id}`, { version: post.version, title: "Made-up article", slug: "made-up", excerpt: "", body: { type: "doc", content: [{ type: "paragraph" }] } });
  const form = await api("POST", "/crm/forms", { template: "prayer", destination: { type: "people" } });
  await api("POST", "/social/connections", { provider: "fake", credential: "harvest-test-credential", accountRef: "test-instagram" });
  const [C] = await q("select slug from communities where tenant_id=$1 order by created_at, id limit 1", [T]);
  await fetch(`${base}${W}/link-in-bio`, { headers: { cookie: ck } }).then((r) => r.text()); await q("update bio_pages set handle='perf-page', draft=jsonb_set(draft,'{blocks}','[{\"type\":\"link\",\"id\":\"block001\",\"tab\":\"home\",\"hidden\":false,\"label\":\"Plan a visit\",\"url\":\"https://example.org/visit\",\"icon\":null}]') where tenant_id=$1", [T]); await q("update bio_pages set published=draft,status='published',published_at=now() where tenant_id=$1", [T]);
  console.log("have", JSON.stringify({ form: form.id, post: post.id, tasks: (await q("select count(*) from tasks where tenant_id=$1", [T]).catch(() => [{}]))[0], funds: (await q("select count(*) from fundraising_campaigns where tenant_id=$1", [T]))[0] }));
  const readProbe = async () => (await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as { reqs: any[] }; const reset = () => fetch(`http://127.0.0.1:${probe}/reset`);
  const rows: any[] = [];
  const init = () => { const w = window as any; w.__lt = 0; w.__hyd = false;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt += Math.max(0, e.duration - 50); }).observe({ type: "longtask", buffered: true });
    const KEY = "__mv"; const load = () => JSON.parse(sessionStorage.getItem(KEY) || "null"); let s: any = load(); const now = () => performance.timeOrigin + performance.now(); const save = () => { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); };
    if (s && s.t && !s.doc) { s.doc = true; if (!s.sign) { s.sign = now(); s.what = "new document"; } save(); }
    w.__arm = (href: string) => { s = { from: location.href, t: 0, sign: 0, what: "", url: 0, last: 0, doc: false }; save(); addEventListener("pointerdown", () => { s.t = now(); save(); }, { once: true, capture: true }); };
    w.__armBack = () => { s = { from: location.href, t: now(), sign: 0, what: "", url: 0, last: 0, doc: false }; save(); history.back(); };
    w.__get = () => s;
    const vis = (e: Element) => e.getClientRects().length > 0;
    const sk = () => [...document.querySelectorAll('[data-slot="skeleton"], .animate-pulse, [aria-busy="true"]')].some(vis); w.__sk = sk;
    new MutationObserver((list) => { if (!s || !s.t) return; const n = now(); let meaningful = false;
      for (const r of list) { const el = r.target as Element; if (r.type === "attributes") { const a = r.attributeName!; if (/^(data-glass-pending|data-pending|aria-busy|data-expanded|aria-expanded|data-app-dock-panel|data-state)$/.test(a) && !s.sign) { s.sign = n; s.what = a + "@" + el.nodeName.toLowerCase(); } }
        else { for (const x of [...r.addedNodes, ...r.removedNodes]) if (x instanceof Element && (x.nodeName !== "SCRIPT" && x.nodeName !== "STYLE" && x.nodeName !== "LINK")) { const main = x.closest("main,[role=dialog],[data-shell-content]") || (r.target as Element).closest?.("main,[role=dialog],[data-shell-content]"); if (main) { meaningful = true; if (!s.sign) { s.sign = n; s.what = "content@" + x.nodeName.toLowerCase() + "." + String((x as any).className?.baseVal ?? (x as any).className ?? "").slice(0, 24); } } } } }
      if (!s.url && location.href !== s.from) { s.url = n; if (!s.sign) { s.sign = n; s.what = "address"; } } if (meaningful) s.last = n; }).observe(document, { subtree: true, childList: true, attributes: true });
    setInterval(() => { if (s && s.t) { if (!s.url && location.href !== s.from) s.url = now(); if (sk()) { s.last = now(); if (!s.skel) s.skel = now(); } if (!w.__stop) save(); } }, 50); };
  for (const prof of (process.env.ZZ_PROF ?? "normal,slow").split(",")) {
    const P = profiles[prof]; const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: base, serviceWorkers: "block" }); await ctx.addCookies(cookies); await ctx.addInitScript("globalThis.__name=(v)=>v;"); await ctx.addInitScript(init);
    const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page); page.on("pageerror", (e) => console.log("pageerror", String(e).slice(0, 160)));
    await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", P.net); await cdp.send("Emulation.setCPUThrottlingRate", { rate: P.cpu });
    let js = 0, live = new Set<string>(), lastNet = 0; const urls: Record<string, string> = {}, since: Record<string, number> = {}, told = new Set<string>();
    cdp.on("Network.requestWillBeSent", (e: any) => { urls[e.requestId] = e.request.url; if (!/presence|chat\/state|heartbeat|notifications|web-vitals|unread/.test(e.request.url)) { live.add(e.requestId); since[e.requestId] = Date.now(); } });
    const done = (e: any) => { if (live.delete(e.requestId)) lastNet = Date.now(); if (/\/_next\/static\/.*\.js/.test(urls[e.requestId] ?? "")) js += e.encodedDataLength ?? 0; }; cdp.on("Network.loadingFinished", done); cdp.on("Network.loadingFailed", done);
    const settle = async (max = 20000) => { const t = Date.now(); let quiet = 0; while (Date.now() - t < max) { const s = await page.evaluate(() => { const s = (window as any).__get?.(); return s ? { last: s.last, url: s.url, sk: (window as any).__sk() } : null; }).catch(() => null); for (const id of [...live]) if (Date.now() - since[id] > 6000) { live.delete(id); const u = (urls[id] ?? "").replace(base, "").replaceAll(T, "T").slice(0, 110); if (!told.has(u)) { told.add(u); console.log("HANGS", u); } } const busy = live.size > 0 || !s || s.sk || Date.now() - lastNet < 500; quiet = busy ? 0 : quiet + 1; if (quiet >= 8) return true; await page.waitForTimeout(80); } return false; };
    const measure = async (name: string, kind: string, act: () => Promise<unknown>, round: string) => {
      await reset(); js = 0; await page.evaluate(() => { (window as any).__lt = 0; });
      try { await act(); } catch (e) { console.log("SKIP", prof, name, String(e).split("\n")[0].slice(0, 160)); return false; }
      await page.waitForTimeout(150); const ok = await settle(); const m = await page.evaluate(() => ({ ...(window as any).__get(), lt: (window as any).__lt, at: location.pathname + location.search }));
      const p = await readProbe(); const reqs = p.reqs.filter((r) => !/presence|chat\/state|web-vitals|_next\/static|heartbeat/.test(r.url)); const nav = reqs.find((r) => r.rsc || /text\/html/.test(r.accept ?? "") || (!r.url.startsWith("/api") && !r.url.startsWith("/_next")));
      const apis = reqs.filter((r) => r !== nav && r.url.startsWith("/api"));
      const row = { prof, round, name, kind, at: m.at.replaceAll(T, "T"), sign: Math.round(m.sign - m.t), what: m.what, skel: m.skel ? Math.round(m.skel - m.t) : null, url: m.url ? Math.round(m.url - m.t) : null, content: Math.round(Math.max(m.last, m.url || 0) - m.t), doc: m.doc, settled: ok, q: nav?.q.length ?? 0, srv: nav ? Math.round((nav.end || nav.first) - nav.start) : 0, apis: apis.length, apiq: apis.reduce((a, r) => a + r.q.length, 0), apims: Math.round(Math.max(0, ...apis.map((r) => (r.end || r.first) - r.start))), slowApi: apis.sort((a, b) => b.end - b.start - (a.end - a.start))[0]?.url.replaceAll(T, "T").slice(0, 70), out: reqs.flatMap((r) => r.out ?? []).filter((o) => !/127\.0\.0\.1|localhost/.test(o.u)).length, jsKB: Math.round(js / 1024), tbt: Math.round(m.lt) };
      if (round === "second") { rows.push(row); } else rows.push(row); console.log(JSON.stringify(row)); return true; };
    const go = async (path: string) => { const here = await page.evaluate(() => location.pathname + location.search).catch(() => ""); if (here !== path) await page.goto(path); await page.waitForTimeout(700); await settle(12000); await page.waitForTimeout(300); };
    const tap = (loc: () => Locator) => async () => { const l = loc().first(); await l.waitFor({ state: "visible", timeout: 8000 }); await l.scrollIntoViewIfNeeded(); await page.evaluate(() => (window as any).__arm("")); await l.tap({ timeout: 8000 }); };
    const back = async (name: string, round: string) => { await page.waitForTimeout(400); await measure(name + " (back)", "back", () => page.evaluate(() => { setTimeout(() => (window as any).__armBack(), 0); }), round); };
    await go(`${W}/home`);
    const dock = await page.locator("[data-phone-tabs] a[href]:visible").evaluateAll((a) => a.map((x) => [x.getAttribute("aria-label")!, x.getAttribute("href")!]));
    await page.locator("[data-app-tools]").tap(); await page.waitForTimeout(900);
    const tiles = await page.locator("[data-app-grid] a[href]").evaluateAll((a) => a.map((x) => [x.getAttribute("aria-label")!, x.getAttribute("href")!])); await page.keyboard.press("Escape"); console.log("dock", JSON.stringify(dock).replaceAll(T, "T"), "tiles", JSON.stringify(tiles).replaceAll(T, "T"));
    await page.goto("/account/welcome"); await page.waitForTimeout(3000); console.log("personal bar", JSON.stringify(await page.locator("[data-phone-tabs] a").evaluateAll((a) => a.map((x) => [x.getAttribute("aria-label"), x.getAttribute("href")])))); await page.goto(`${W}/home`);
    const row = (re: string) => () => page.locator(`main a[href*="${re}"]:not([href$="/new"]):not([href*="/new?"]):visible`);
    const details: [string, string, () => Locator][] = [
      ["A person", `${W}/crm/people`, row("/crm/people/")], ["A task", `${W}/crm/tasks`, () => page.locator('main [data-task-open]:visible, main li button:not([role=checkbox]):visible, main li a:visible').filter({ hasText: /\w{4}/ })],
      ["A project", `${W}/campaigns`, row("/campaigns/")], ["An event", `${W}/events`, row("/events/")], ["A community", `${W}/communities`, row("/communities/")], ["A chat (community)", `/communities/${C.slug}/home`, () => page.locator('[data-community-tab="chat"]')],
      ["An article", `${W}/blog`, row("/blog/")], ["A form", `${W}/crm/forms`, row("/crm/forms/")], ["A fundraiser", `${W}/giving/fundraising`, row("/giving/fundraising/")], ["A post (community)", `/communities/${C.slug}/forum`, () => page.locator('#community-main a[href*="/posts/"]:visible')], ["An event (community)", `/communities/${C.slug}/events`, () => page.locator('[data-phone-event] button:visible')], ["Overview (community)", `/communities/${C.slug}/forum`, () => page.locator('[data-community-tab="home"]')], ["Discover (personal bar)", "/account/welcome", () => page.locator('[data-phone-tabs] a[href^="/discover"]:visible')], ["Connect (personal bar)", "/account/welcome", () => page.locator('[data-phone-tabs] a[href="/account/connect"]:visible')],
      ["Directory", "/account/welcome", () => page.locator('[data-app-grid] a[href*="/account/churches"]')], ["Public page from hub", `${W}/pages`, () => page.locator(`main a[href*="church-profile"]:visible, main a[href*="link-in-bio"]:visible`)]];
    for (const round of ["first", "second"]) {
      for (const [n, href] of dock) { await go(href.endsWith("/home") ? `${W}/crm/people` : `${W}/home`); if (await measure(`Bar: ${n}`, "bar", tap(() => page.locator(`[data-phone-tabs] a[href="${href}"]:visible`)), round)) await back(`Bar: ${n}`, round); }
      for (const [n, href] of tiles) { await go(`${W}/home`); await page.locator("[data-app-tools]").tap(); await page.waitForTimeout(700); if (await measure(`Drawer: ${n}`, "tile", tap(() => page.locator(`[data-app-grid] a[href="${href}"]`)), round)) await back(`Drawer: ${n}`, round); }
      for (const [n, from, loc] of details) { await go(from); if (n === "Directory") { await page.locator("[data-app-tools]").first().tap().catch(() => {}); await page.waitForTimeout(700); } if (await measure(n, "open", tap(loc), round)) await back(n, round); }
      for (const [from, want] of [["Workspace", "Tasks|Calendar"], ["Finances", "Fundraising|Gifts"], ["Products", "Courses"]] as const) { const tile = tiles.find(([n]) => n === from); if (!tile) { console.log("no tile", from); continue; }
        for (const w of want.split("|")) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); await go(tile[1]); const btn = page.locator("button[data-phone-identity]:visible").first(); if (!(await btn.count())) { console.log("no title list on", from); break; } await btn.tap(); await page.waitForTimeout(900);
          if (await measure(`List: ${from} > ${w}`, "list", tap(() => page.getByRole("dialog").last().locator("a").filter({ hasText: new RegExp(`^\\s*${w}`) })), round)) await back(`List: ${from} > ${w}`, round); else console.log("list has", JSON.stringify(await page.getByRole("dialog").last().locator("a").allInnerTexts().catch(() => []))); await page.goto(`${W}/home`); } }
      await go(`${W}/home`); await page.keyboard.press("Escape"); await measure("Public page (by address)", "open", () => page.evaluate(() => { const w = window as any; const t = performance.timeOrigin + performance.now(); sessionStorage.setItem("__mv", JSON.stringify({ from: location.href, t, sign: 0, what: "", url: 0, last: 0, doc: false })); w.__stop = true; location.href = "/@perf-page"; }), round);
      await go(`${W}/home`); await measure("Account menu", "open", tap(() => page.locator('[data-phone-avatar]:visible, header button[aria-label*="ccount"]:visible, header button[aria-label*="rofile"]:visible')), round); await page.waitForTimeout(500);
      const set = page.getByRole("button", { name: /^Settings/ }).or(page.getByRole("link", { name: /^Settings/ })).filter({ visible: true }); if (await measure("Settings", "open", tap(() => set), round)) { console.log("settings has", JSON.stringify((await page.getByRole("dialog").last().locator("a,button").allInnerTexts().catch(() => [])).slice(0, 30)));
        for (const s of ["Members and access", "General preferences"]) { if (await measure(`Settings: ${s}`, "open", tap(() => page.getByRole("dialog").locator("a,button").filter({ hasText: new RegExp(`^${s}`) }).filter({ visible: true })), round)) await page.waitForTimeout(300); await page.goto(`${W}/home?settings=home`).catch(() => {}); await settle(8000); } }
    }
    await ctx.close();
  }
  writeFileSync(`${OUT}/moves-${process.env.ZZ_PROF ?? "all"}.json`, JSON.stringify(rows)); console.log("DONE");
} catch (e) { console.error(e); }
await browser.close(); await app.close(); process.exit(0);
