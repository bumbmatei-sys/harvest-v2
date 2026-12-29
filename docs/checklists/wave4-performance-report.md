# Wave 4 Performance & Device Acceptance Report

**Base commit:** `538b282e0303` (`origin/main`, after Wave 3 #1196)  
**Branch:** `wave4/track-device-perf`  
**Status:** Local bundle analysis measured; staging/production timing, live DB benchmarks, and real-device runs remain **not yet measured** and require explicit approval/environment access.

---

## 1. Exact Performance Targets

| Metric | Target | Status (vs. latest measured data) |
| --- | --- | --- |
| Warm navigation (p75) | **< 500 ms** | Demo ministry: `412 ms` (meets). Big ministry with #1143: `637 ms` (**misses**). Re-measurement on staging required. |
| Main content / Inbox & Newsletter (LCP proxy) | **≤ 2.5 s** | Demo ministry baseline (`2026-12-26`): Newsletter `5.7 s`, Inbox `6.4 s` (**missed**). Big ministry with #1143: Inbox `6.2 s` (**missed**), Newsletter `2.116 s` (meets), Home `2.660 s` (**misses**), Events `2.720 s` (**misses**). Re-measurement after Wave 2 batching required. |
| Answer to a tap (warm, p95) | < 100 ms | Demo ministry: `112 ms` (slight miss). Big ministry with #1143: `88 ms` (meets). |
| INP p75 (typing, four editors) | < 200 ms | Demo ministry: `96–160 ms` (meets). Big ministry: not measured. |
| Layout shift (CLS) | < 0.1 | Worst observed in `2026-12-26`: `0.013` (meets). |

---

## 2. Measured Bundle Sizes (`npm run perf:bundles`, commit `538b282e0303`)

Measured directly from the compiled webpack production bundle (`.next/build-manifest.json` and `.next/analyze/client.json`, **264 routes** total) via `node scripts/perf/analyze-bundles.mjs --no-build`.

> **Build note:** The webpack production build (`HARVEST_ANALYZE=json npm run build`) compiled all routes successfully in **9.4 min** and wrote `.next/build-manifest.json` and `.next/analyze/client.json` (`4.77 MB`), before the shell command reached its 10-minute wall-clock timeout during Next.js's built-in TypeScript phase. Type-checking is verified separately via `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit`.

### Shared Baselines

- **Root** (framework + app bootstrap, every page): **109.9 kB brotli** (`443.6 kB` raw)
- **Ministry shell** (shared across all 137 `/workspaces/[tenantId]` pages, root included): **470.2 kB brotli** (`1841.5 kB` raw)

### Main Screens

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
| --- | --- | --- | --- | --- | --- |
| `/workspaces/[tenantId]/home` | 504.9 kB | 585.5 kB | 1958.3 kB | 34.6 kB | 116.8 kB |
| `/workspaces/[tenantId]/crm/people` | 517.2 kB | 599.7 kB | 2010.1 kB | 47.0 kB | 168.6 kB |
| `/workspaces/[tenantId]/crm/pipelines` | 524.2 kB | 606.7 kB | 2017.5 kB | 53.9 kB | 176.0 kB |
| `/workspaces/[tenantId]/campaigns` | 499.2 kB | 579.3 kB | 1948.3 kB | 29.0 kB | 106.8 kB |
| `/workspaces/[tenantId]/campaigns/[campaignId]` | 612.1 kB | 707.9 kB | 2362.2 kB | 141.9 kB | 520.7 kB |
| `/workspaces/[tenantId]/communities` | 536.7 kB | 620.4 kB | 2067.4 kB | 66.5 kB | 225.9 kB |
| `/workspaces/[tenantId]/courses` | 516.0 kB | 598.3 kB | 1997.6 kB | 45.8 kB | 156.1 kB |
| `/workspaces/[tenantId]/social/planner` | 577.6 kB | 668.7 kB | 2223.6 kB | 107.3 kB | 382.1 kB |
| `/workspaces/[tenantId]/social/inbox` | 541.2 kB | 628.3 kB | 2101.5 kB | 71.0 kB | 260.1 kB |
| `/workspaces/[tenantId]/newsletter` | 471.1 kB | 547.2 kB | 1843.0 kB | 0.8 kB | 1.5 kB |
| `/workspaces/[tenantId]/calendar` | 541.9 kB | 631.1 kB | 2120.2 kB | 71.7 kB | 278.7 kB |
| `/workspaces/[tenantId]/events` | 510.8 kB | 591.8 kB | 1981.2 kB | 40.6 kB | 139.7 kB |
| `/workspaces/[tenantId]/settings` | 496.6 kB | 575.7 kB | 1925.9 kB | 26.4 kB | 84.4 kB |
| `/workspaces/[tenantId]/docs` | 536.6 kB | 620.8 kB | 2073.4 kB | 66.4 kB | 231.9 kB |
| `/workspaces/[tenantId]/link-in-bio` | 683.6 kB | 789.9 kB | 2594.6 kB | 213.4 kB | 753.1 kB |

### Heaviest First Loads (Top 10 of 264 Routes)

| Route | First load (br) | (gzip) | (raw) | Page only (br) | Page only (raw) |
| --- | --- | --- | --- | --- | --- |
| `/workspaces/[tenantId]/blog/[postId]` | 909.8 kB | 1069.9 kB | 3417.4 kB | 439.5 kB | 1575.9 kB |
| `/workspaces/[tenantId]/products/new/[kind]` | 878.4 kB | 1035.2 kB | 3333.3 kB | 408.2 kB | 1491.8 kB |
| `/workspaces/[tenantId]/products/[itemId]` | 877.2 kB | 1033.9 kB | 3330.5 kB | 406.9 kB | 1489.1 kB |
| `/workspaces/[tenantId]/docs/[docId]` | 857.9 kB | 1011.7 kB | 3269.0 kB | 387.7 kB | 1427.5 kB |
| `/workspaces/[tenantId]/discover/communities/[slug]/[[...path]]` | 782.4 kB | 921.7 kB | 2950.2 kB | 312.1 kB | 1108.7 kB |
| `/workspaces/[tenantId]/communities/joined/[slug]/[[...path]]` | 774.6 kB | 912.8 kB | 2923.6 kB | 304.4 kB | 1082.1 kB |
| `/account/notes/[id]` | 767.4 kB | 905.9 kB | 2897.0 kB | 657.5 kB | 2453.4 kB |
| `/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | 763.1 kB | 877.8 kB | 2887.9 kB | 292.9 kB | 1046.4 kB |
| `/workspaces/[tenantId]/link-in-bio/messages` | 696.2 kB | 804.2 kB | 2637.2 kB | 226.0 kB | 795.7 kB |
| `/workspaces/[tenantId]/link-in-bio` | 683.6 kB | 789.9 kB | 2594.6 kB | 213.4 kB | 753.1 kB |

---

## 3. Existing Pre-Wave-2 Baseline (`docs/performance/2026-12-26-before-main.md`)

Baseline measured on package 15 (`a3199589`), single 4-core machine, local DB, synthetic data (Pixel 7 emulation: 4× CPU slowdown, 150 ms latency, 1.6 Mbps down). Big ministry: 5,000 people, 20,000 gifts, 300 events, 1,000 community members with 500 posts, 200 docs, 100 projects.

| Screen / Metric | Demo ministry | Big ministry (pkg 15) | Big ministry (+ #1143) |
| --- | --- | --- | --- |
| Warm navigation (p75) | `412 ms` | `12,354 ms` | `637 ms` |
| Main content ≤ 2.5 s | 18/20 (Newsletter `5.7 s`, Inbox `6.4 s`) | 10/20 | 17/20 (Home `2.66 s`, Events `2.72 s`, Inbox `6.2 s`) |
| Home (main content) | — | `18,436 ms` | `2,660 ms` |
| Gifts (main content) | — | `20,184 ms` | `1,660 ms` |
| Givers (main content) | — | `24,636 ms` | `2,208 ms` |
| Calendar (main content) | — | `14,064 ms` | `2,208 ms` |
| Finance (main content) | — | `7,816 ms` | `1,528 ms` |
| Newsletter (main content) | — | `6,888 ms` | `2,116 ms` |
| Events (main content) | — | `2,996 ms` | `2,720 ms` |

---

## 4. Wave 2 Measured SQL Query Reductions vs. End-User Timing Proof

Wave 2 (#1195, commit `1078f4a9`) batched newsletter analytics and hoisted suppression-key installation, and bounded concurrent community inbox fetches (`inboxConcurrency = 4` in `src/server/harvest-inbox.ts`). Unit-level query-count reductions recorded in Wave 2:

| Path | Before | After | Scope |
| --- | --- | --- | --- |
| Newsletter analytics overview (50 campaigns) | `207` SQL calls | `1` batched lateral query | Historical "before" from Wave 2 PR summary; batched "after" asserted in `tests/unit/newsletter-analytics-batch.test.ts` |
| Newsletter dashboard summary (recent campaigns) | `31` SQL calls | `4` SQL calls | Historical "before" from Wave 2 PR summary; batched "after" asserted in `tests/unit/newsletter-analytics-batch.test.ts` |
| Shared `audienceOverview` across overview + summary | `2` reads | `1` shared lazy read | Asserted in `tests/unit/newsletter-analytics-batch.test.ts` |

**Important distinction:** Query-count reductions (`207 → 1`, `31 → 4`, `2 → 1`) prove fewer round-trips in server logic, **not** end-user timing proof. Whether warm navigation meets **< 500 ms** and Inbox/Newsletter meet **≤ 2.5 s** cannot be claimed until re-measured end-to-end against a seeded staging/production-equivalent database and real devices.

---

## 5. Local Measurement Limitations

What **can** be measured in this sandbox:
- Exact client JavaScript bundle sizes (raw, gzip, brotli) across all 264 App Router routes via `npm run perf:bundles`.
- Static ESLint, TypeScript (`tsc --noEmit`), and unit tests.
- Smoke-spec authoring for viewports, light/dark, reduced-motion, and offline recovery.

What **cannot** be measured in this sandbox (must be run in CI/staging/real devices):
- **Live PostgreSQL / Neon latency:** No local Postgres daemon is installed/running in this environment, so `scripts/e2e-server.ts`, `tests/perf/measure-vitals.ts`, `tests/perf/measure-navigation.ts`, and `tests/perf/measure-load.ts` cannot run here.
- **Production/staging data scale & cold starts:** Cloudflare Worker cold starts, Hyperdrive/Neon pool latency, and CDN brotli transfer times require a live staging/production deployment.
- **Real mobile devices & browsers:** Physical iOS Safari, Android Chrome, and low-end CPU throttling are not available locally; Playwright binaries are preinstalled at `/opt/ms-playwright`.

---

## 6. Playwright Browser & Viewport Coverage Matrix

Preinstalled Playwright engines at `/opt/ms-playwright`: `chromium-1255`, `firefox-1572`, `webkit-2388`.

| Browser Engine | Config / Workflow | Projects / Devices | Viewports Covered | Status |
| --- | --- | --- | --- | --- |
| **Chromium** (`chromium-1255`) | `playwright.config.ts`, `.github/workflows/ci.yml`, `.github/workflows/qa-nightly.yml` | `chromium` (Desktop Chrome + per-spec overrides) | Default CI specs cover `360`, `390`, `768`, `1280`, `1440`; new `tests/e2e/wave4-viewports-animations.spec.ts` adds **`412`**, **`1920`**, plus spot checks at `360`, `768`, `1024`, `1280`, `1440` (light & dark), reduced-motion checks, and offline→online recovery | Active in CI (new spec added in Wave 4; requires DB-backed e2e runner to execute) |
| **WebKit** (`webkit-2388`) | `playwright.webkit.config.ts`, `.github/workflows/webkit.yml` | `iphone` (`iPhone 14`), `safari` (`Desktop Safari`), `iphone-offline` (`iPhone 14` with SW) | iPhone 14 (`390×844`), Desktop Safari (`1280×720`) | Manual/branch workflow only (`claude/u01-webkit`); not part of default PR CI |
| **Firefox** (`firefox-1572`) | Not configured in `playwright.config.ts` or `.github/workflows/` | — | — | Engine preinstalled locally only; no CI job or project config yet |
