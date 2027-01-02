import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, devices, type Page } from "playwright";
import { startLocalApp } from "./local-app";
const port = 3192, probe = 3193, OUT = process.env.ZZ_OUT!, runs = Number(process.env.ZZ_RUNS ?? 3);
mkdirSync(OUT, { recursive: true });
process.env.HARVEST_PERF_BIG = process.env.ZZ_BIG ?? "1";
const app = await startLocalApp(port, { HARVEST_PERF_PROBE_PORT: String(probe), NODE_OPTIONS: "--import ./tests/perf/zz-probe.mjs", ZZ_DELAY: process.env.ZZ_DELAY ?? "0", ...(process.env.ZZ_STACK ? { ZZ_STACK: "1" } : {}), HARVEST_COMMUNITY_LIVE_COMMENTS: "enabled" });
const { database: { admin }, tenantId: T, ownerId } = app;
const seedClient = await admin.connect(); const q = async (text: string, v: unknown[] = []) => (await seedClient.query(text, v)).rows;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
try {
  const [C] = await q("select id, slug from communities where tenant_id=$1 order by created_at, id limit 1", [T]);
  const mem = (n: number) => `big-member-${n}-${T}`;
  const big = process.env.ZZ_BIG !== "0";
  if (big) {
    await q("set session_replication_role=replica");
    await q(`insert into community_channels (tenant_id,community_id,name,position) select $1,$2,'Made-up channel '||g,g from generate_series(1,5) g`, [T, C.id]);
    await q(`with i as (insert into catalog_items (tenant_id,kind,slug,title,state,visibility,created_by) select $1::uuid,case when g<=8 then 'course' else 'download' end,'made-up-'||g||'-'||left($1::uuid::text,8),'Made-up item '||g,'published','community',$3 from generate_series(1,16) g returning id,kind) insert into community_product_links (tenant_id,community_id,item_id,kind,position) select $1,$2,id,kind,(row_number() over ())::int from i`, [T, C.id, ownerId]);
    await q(`insert into entitlements (tenant_id,user_id,resource_type,resource_id,source) select $1,user_id,'community',$2,'admin_grant' from community_memberships where community_id=$2 and user_id like 'big-member-%'`, [T, C.id]);
    await q(`update events set status='published', published_at=now() where tenant_id=$1 and title like 'Big event %'`, [T]);
    await q(`insert into community_event_links (tenant_id,event_id,community_id) select $1,id,$2 from events where tenant_id=$1 and title like 'Big event %' and starts_at between now() and now()+interval '100 days' on conflict do nothing`, [T, C.id]);
    // 3 comments and 5 likes on each post; 300 chat messages in every channel; 30 conversations of 10 messages for the host and for the member.
    await q(`insert into community_comments (tenant_id, community_id, post_id, author_id, body, created_at) select $1,$2,p.id,'big-member-'||(1+(g*7+length(p.title))%(case when $3<>'' then 1000 end))||'-'||$3::text,'A made-up comment '||g, now() from community_posts p, generate_series(1,3) g where p.community_id=$2`, [T, C.id, T]);
    await q(`insert into community_likes (tenant_id, community_id, target_type, target_id, user_id) select $1,$2,'post',p.id,'big-member-'||(g*11)||'-'||$3::text from community_posts p, generate_series(1,5) g where p.community_id=$2 on conflict do nothing`, [T, C.id, T]);
    await q(`update community_channels set last_rev=0 where community_id=$1 and not exists (select 1 from community_messages m where m.channel_id=community_channels.id)`, [C.id]);
    await q(`insert into community_messages (tenant_id,community_id,channel_id,author_id,client_id,body,seq,rev,created_at) select $1,$2,c.id,'big-member-'||(1+(g*13)%1000)||'-'||$3::text,gen_random_uuid(),'Made-up chat message number '||g||' for the speed test.',c.last_rev+g,c.last_rev+g,now()-((301-g)||' minutes')::interval from community_channels c, generate_series(1,300) g where c.community_id=$2`, [T, C.id, T]);
    await q(`update community_channels set last_rev=last_rev+300, last_message_at=now() where community_id=$1`, [C.id]);
    for (const me of [ownerId, mem(5)]) {
      await q(`with c as (insert into community_dm_conversations (tenant_id,community_id,pair_key,origin,started_by,last_rev,last_sender_id,last_message_at) select $1,$2,public.community_dm_pair($4,'big-member-'||(100+g)||'-'||$3::text),'member',$4,10,$4,now()-(g||' minutes')::interval from generate_series(1,30) g returning id,pair_key),
        p as (insert into community_dm_participants (tenant_id,community_id,conversation_id,user_id,last_read_seq) select $1,$2,c.id,u,8 from c, lateral jsonb_array_elements_text(c.pair_key::jsonb) u returning 1)
        insert into community_dm_messages (tenant_id,community_id,conversation_id,author_id,client_id,request_hash,body,seq,rev) select $1,$2,c.id,$4,gen_random_uuid(),'x','Made-up message '||g,g,g from c, generate_series(1,10) g`, [T, C.id, T, me]);
    }
    await q("set session_replication_role=origin"); await q("analyze");
  }
  console.log("counts", JSON.stringify(await q(`select (select count(*) from community_memberships where community_id=$1) m,(select count(*) from community_posts where community_id=$1) p,(select count(*) from community_messages where community_id=$1) msg,(select count(*) from community_channels where community_id=$1) ch,(select count(*) from community_product_links where community_id=$1) prod,(select count(*) from events where tenant_id=$2) ev,(select count(*) from community_dm_conversations where community_id=$1) dm`, [C.id, T])));
  const email: Record<string, string> = { host: app.email };
  if (big) email.member = (await q("select email from users where id=$1", [mem(5)]))[0].email;
  else { const r = await q("select u.id,u.email from community_memberships m join users u on u.id=m.user_id where community_id=$1 and m.role='member' and m.status='active' and u.email is not null limit 1", [C.id]); if (r[0]) email.member = r[0].email; }
  const readProbe = async () => (await (await fetch(`http://127.0.0.1:${probe}/`)).json()) as { reqs: any[]; orphan: any[] };
  const reset = () => fetch(`http://127.0.0.1:${probe}/reset`);
  const base = app.base, own = `/communities/${C.slug}`;
  const steps: { id: string; path: string; sel: string; tap: (p: Page) => Promise<void>; before?: (p: Page) => Promise<void> }[] = [
    { id: "forum", path: "/forum", sel: "[data-forum-phone] h1", tap: (p) => p.locator('[data-community-tab="forum"]').tap() },
    { id: "chat", path: "/chat", sel: '[data-community-chrome] [class*="cp-item"]', tap: (p) => p.locator('[data-community-tab="chat"]').tap() },
    { id: "open a channel", path: "/chat", sel: '[data-cp-room] [data-message-id], [data-cp-room] li, [data-cp-room] article', tap: (p) => p.locator('[data-community-chrome] .cp-item').first().tap() },
    { id: "events", path: "/events", sel: "[data-community-events], #events-title", tap: (p) => p.locator('[data-community-tab="events"]').tap() },
    { id: "classroom", path: "/classroom", sel: "#community-main h1, #community-main h2", before: async (p) => { await p.locator("[data-community-phone-header] [data-community-menu]").tap(); await p.waitForTimeout(700); }, tap: (p) => p.getByRole("button", { name: /^Classroom/ }).first().tap() },
    { id: "members (sheet)", path: "/classroom", sel: '[role="dialog"] input[type="search"]', before: async (p) => { await p.locator("[data-community-phone-header] [data-community-menu]").tap(); await p.waitForTimeout(700); }, tap: (p) => p.getByRole("button", { name: /^Members/ }).last().tap() },
    { id: "messages", path: "/messages", sel: "[data-community-chrome] .cp-item", before: async (p) => { await p.keyboard.press("Escape"); await p.waitForTimeout(700); }, tap: (p) => p.locator('[data-community-tab="messages"]').tap() },
    { id: "overview", path: "/home", sel: "[data-community-overview]", tap: (p) => p.locator('[data-community-tab="home"]').tap() },
  ];
  const all: any[] = [];
  for (const who of Object.keys(email)) {
    const signed = await fetch(`${base}/api/qa/sign-in`, { method: "POST", headers: { origin: base, "content-type": "application/json", "x-qa-preview-token": app.qaToken }, body: JSON.stringify({ email: email[who] }) });
    if (signed.status !== 204) { console.log("signin", who, signed.status); continue; }
    const cookies = signed.headers.getSetCookie().map((c) => { const [nv] = c.split(";"), i = nv.indexOf("="); return { name: nv.slice(0, i), value: decodeURIComponent(nv.slice(i + 1)), url: base }; });
    const ck = cookies.map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join("; ");
    // The server's own first use of each route is not the phone's wait: open every route once first.
    for (const s of ["/home", "/forum", "/chat", "/events", "/classroom", "/members", "/messages"]) { const r = await fetch(base + own + s, { headers: { cookie: ck }, redirect: "manual" }); await r.text(); if (r.status !== 200) console.log(who, s, r.status, r.headers.get("location")); }
    for (let run = 0; run < runs; run++) {
      const ctx = await browser.newContext({ ...devices["Pixel 7"], baseURL: base, serviceWorkers: "block" });
      await ctx.addCookies(cookies);
      await ctx.addInitScript("globalThis.__name=(v)=>v;");
      await ctx.addInitScript(() => {
        const w = window as any; w.__lt = []; w.__ev = [];
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lt.push([e.startTime, e.duration]); }).observe({ type: "longtask", buffered: true });
        new PerformanceObserver((l) => { for (const e of l.getEntries() as any) if (e.interactionId) w.__ev.push([e.name, e.startTime, e.duration]); }).observe({ type: "event", buffered: true, durationThreshold: 16 } as any);
        w.__arm = (path: string, sel: string) => {
          w.__m = { t: 0, fb: 0, what: "", url: 0, content: 0 };
          const m = w.__m;
          addEventListener("pointerdown", (e) => { m.t = e.timeStamp; }, { once: true, capture: true });
          const before = document.querySelector("#community-main")?.firstElementChild;
          const obs = new MutationObserver((list) => { if (!m.t || m.fb) return; const r = list.find((x) => { const n = x.target as Element; return !n.closest?.("[data-web-vitals]") && !/^(style)$/.test(x.attributeName ?? "") || x.attributeName === "style"; }); if (!r) return; m.fb = -1; const el = r.target as Element; m.what = `${r.type}:${r.attributeName ?? ""}@${el.nodeName.toLowerCase()} ${[...(el.attributes ?? [])].filter((a) => a.name.startsWith("data-")).slice(0, 2).map((a) => a.name).join(",")}`; requestAnimationFrame((n) => { m.fb = performance.now(); }); });
          obs.observe(document.documentElement, { subtree: true, childList: true, attributes: true });
          const tick = () => { if (m.t) { if (!m.url && location.pathname.endsWith(path)) m.url = performance.now();
            const el = document.querySelector(sel) as HTMLElement | null; const main = document.querySelector("#community-main")?.firstElementChild;
            if (!m.content && m.url && el && el.getClientRects().length && (el.closest('[role="dialog"]') || el.closest("[data-cp-room]") || main !== before)) { requestAnimationFrame(() => setTimeout(() => { m.content = performance.now(); obs.disconnect(); }, 0)); return; } }
            requestAnimationFrame(tick); };
          requestAnimationFrame(tick);
        };
      });
      const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
      page.on("pageerror", (e) => console.log("pageerror", who, String(e).slice(0, 200)));
      await cdp.send("Network.enable"); await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      let net: Record<string, { type: string; url: string; bytes: number }> = {};
      cdp.on("Network.responseReceived", (e) => { net[e.requestId] = { type: e.type, url: e.response.url, bytes: 0 }; });
      cdp.on("Network.loadingFinished", (e) => { if (net[e.requestId]) net[e.requestId].bytes = e.encodedDataLength; });
      const sums = () => { const v = Object.values(net); const js = v.filter((x) => x.type === "Script").reduce((a, x) => a + x.bytes, 0), rsc = v.filter((x) => x.url.includes("_rsc=")).reduce((a, x) => a + x.bytes, 0); return { jsKB: Math.round(js / 1024), rscKB: Math.round(rsc / 1024), otherKB: Math.round((v.reduce((a, x) => a + x.bytes, 0) - js - rsc) / 1024) }; };
      const server = (r: any[]) => r.filter((x) => x.url.startsWith("/communities") || x.url.startsWith("/api")).map((x) => ({ url: x.url.replace(C.slug, "S").replace(/_rsc=.*/, "_rsc").slice(0, 90), m: x.method, n: x.q.length, first: Math.round(x.first - x.start), ms: Math.round((x.end || x.first) - x.start), st: x.status, tx: x.q.filter((y: any) => /^begin/i.test(y.sql)).length, db: Math.round(x.q.reduce((a: number, y: any) => a + y.ms, 0)) }));
      const scroll = async () => {
        await page.evaluate(() => { const w = window as any; w.__lt.length = 0; w.__f = []; let last = performance.now(); w.__go = true; const f = (n: number) => { w.__f.push(n - last); last = n; if (w.__go) requestAnimationFrame(f); }; requestAnimationFrame(f); });
        for (let i = 0; i < 4; i++) { let y = 640; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y }] });
          for (let k = 0; k < 14; k++) { y -= 36; await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y }] }); await new Promise((r) => setTimeout(r, 12)); }
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await page.waitForTimeout(500); }
        return page.evaluate(() => { const w = window as any; w.__go = false; const f = w.__f.slice(2); return { lt: w.__lt.length, ltMax: Math.round(Math.max(0, ...w.__lt.map((x: number[]) => x[1]))), frames: f.length, slow: f.filter((x: number) => x > 34).length, worst: Math.round(Math.max(0, ...f)), y: Math.round(Math.max(scrollY, ...[...document.querySelectorAll('*')].map((e) => e.scrollTop))) }; });
      };
      // Cold: first visit by address to the overview.
      await reset(); const t0 = Date.now();
      await page.goto(own + "/home", { waitUntil: "commit" });
      await page.waitForSelector("[data-community-overview]", { timeout: 60000 }); const shown = Date.now() - t0;
      const ready = await page.evaluate(() => new Promise<number>((r) => { const f = () => { const b = document.querySelector("[data-community-menu]"); if (b && Object.keys(b).some((k) => k.startsWith("__reactProps"))) r(performance.now()); else requestAnimationFrame(f); }; f(); }));
      await page.waitForLoadState("networkidle").catch(() => {}); await page.waitForTimeout(1500);
      const nav = await page.evaluate(() => { const n = performance.getEntriesByType("navigation")[0] as any, w = window as any; return { ttfb: Math.round(n.responseStart), lt: w.__lt.length, tbt: Math.round(w.__lt.reduce((a: number, x: number[]) => a + Math.max(0, x[1] - 50), 0)), ltMax: Math.round(Math.max(0, ...w.__lt.map((x: number[]) => x[1]))) }; });
      const p0 = await readProbe();
      const s0 = await scroll(); await page.evaluate(() => scrollTo(0, 0));
      const row0 = { who, run, round: "cold", step: "overview (address)", feedback: null, content: shown, ready: Math.round(ready), ...nav, ...sums(), server: server(p0.reqs), scroll: s0 };
      all.push(row0); console.log(JSON.stringify(row0));
      if (run === 0) writeFileSync(`${OUT}/${who}-overview-sql.json`, JSON.stringify(p0.reqs.filter((r: any) => r.url.startsWith("/comm") || r.url.startsWith("/api")), null, 1));
      for (const round of ["first tap", "warm"]) for (const s of steps) {
        if (s.before) await s.before(page);
        await page.evaluate(() => { scrollTo(0, 0); document.querySelectorAll("*").forEach((e) => { if (e.scrollTop) e.scrollTop = 0; }); (window as any).__lt.length = 0; (window as any).__ev.length = 0; });
        await page.waitForTimeout(600); net = {}; await reset();
        await page.evaluate(([a, b]) => (window as any).__arm(a, b), [s.path, s.sel]);
        try { await s.tap(page); await page.waitForFunction(() => (window as any).__m.content > 0, null, { timeout: 30000 }); }
        catch (e) { console.log("FAIL", who, round, s.id, String(e).slice(0, 200), await page.evaluate(() => location.pathname)); await page.screenshot({ path: `${OUT}/fail-${who}-${s.id.replace(/\W/g, "")}.png` }); continue; }
        await page.waitForTimeout(1200);
        const m = await page.evaluate(() => { const w = window as any, m = w.__m; return { feedback: Math.round(m.fb - m.t), what: m.what, url: Math.round(m.url - m.t), content: Math.round(m.content - m.t), inp: Math.round(Math.max(0, ...w.__ev.map((e: any) => e[2]))), lt: w.__lt.length, tbt: Math.round(w.__lt.reduce((a: number, x: number[]) => a + Math.max(0, x[1] - 50), 0)), ltMax: Math.round(Math.max(0, ...w.__lt.map((x: number[]) => x[1]))) }; });
        const p = await readProbe();
        if (run === 0 && round === "warm") { writeFileSync(`${OUT}/${who}-${s.id.replace(/\W/g, "")}-sql.json`, JSON.stringify(p.reqs.filter((r: any) => r.url.startsWith("/comm") || r.url.startsWith("/api")), null, 1)); await page.screenshot({ path: `${OUT}/${who}-${s.id.replace(/\W/g, "")}.png` }); }
        const sm = sums(); const sc = round === "warm" && !s.id.includes("sheet") ? await scroll() : null;
        const row = { who, run, round, step: s.id, ...m, ...sm, server: server(p.reqs), scroll: sc };
        all.push(row); console.log(JSON.stringify(row));
      }
      await ctx.close();
    }
  }
  writeFileSync(`${OUT}/all.json`, JSON.stringify(all));
  console.log("DONE");
} catch (e) { console.error(e); }
seedClient.release(); await browser.close(); await app.close(); process.exit(0);
