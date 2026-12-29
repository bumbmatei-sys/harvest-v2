# Wave 5 Track C — Duration-Weighted Playwright Sharding, Phase 0 Split & Wait Audit

Baseline source: green CI run **`52500113130`** (`bumbmatei-sys/harvest-v2`, extracted `2026-12-29`).

Committed artifacts:
- `tests/e2e/shard-timings.json` — real per-file elapsed ms for **470** spec files (469 sharded + `phase0-audit.spec.ts`), sorted deterministically, conservative `defaultWeightMs = 29000` (p75 rounded to nearest second) for unknown/new/renamed specs.
- `scripts/e2e-shard-plan.ts` — deterministic Longest-Processing-Time-First (LPT) greedy bin-packer with `--shard=i/N`, `list`, `--mode=json`, and `--mode=table` modes.
- `scripts/check-e2e-parity.ts` — fail-closed parity gate verifying union of all `N` shards equals the full non-`@phase0-audit` spec set with zero missing, duplicated, extra, or empty shards.
- `tests/unit/e2e-shard-plan.test.ts` — unit tests for determinism, mixed `@phase0-audit` protection, unknown-file inclusion, exact parity, and skew across `N = 8, 12, 14, 16`.

---

## 1. Baseline Skew (`run 52500113130`, `N = 8` Playwright count-based shards)

Playwright's built-in `--shard=i/N` splits by **test count in contiguous blocks**, not by duration. In run `52500113130`:

| Shard | Tests | Sum of test durations | Playwright reported (incl. `webServer` startup) | Job wall clock |
| --- | ---: | ---: | ---: | ---: |
| `browser 1/8` | 136 | **33.96m** (2037.3s) | 39.9m | **42.02m** |
| `browser 2/8` | 134 | 22.50m (1349.8s) | 28.2m | 30.22m |
| `browser 3/8` | 150 | 22.97m (1378.1s) | 28.9m | 31.02m |
| `browser 4/8` | 120 | 25.14m (1508.6s) | 30.7m | 32.73m |
| `browser 5/8` | 135 | 26.01m (1560.6s) | 30.3m | 32.42m |
| `browser 6/8` | 155 | 21.19m (1271.3s) | 26.9m | 29.02m |
| `browser 7/8` | 103 | **5.70m** (342.2s) | 10.2m | **11.95m** |
| `browser 8/8` | 128 | 13.94m (836.5s) | 18.1m | 20.12m |
| **Total (1..8)** | **1,061** | **171.41m** (10,284.4s) | — | — |

- **Test-duration skew (slowest / fastest):** `33.96m / 5.70m = 5.95×` (spread **28.26m**).
- **Job wall-time skew:** `42.02m / 11.95m = 3.52×` (spread **30.07m**).
- **Gap between job wall time and test execution:** ~**6–8m** per shard (`webServer` startup + runner setup + cleanup).

Top 10 slowest sharded specs in run `52500113130`:
1. `tests/e2e/phone-first-paint.spec.ts` — 232.5s (3 tests, shard 5)
2. `tests/e2e/onboarding-first-run.spec.ts` — 225.7s (6 tests, shard 5)
3. `tests/e2e/back-after-sign-in.spec.ts` — 198.0s (1 test, shard 1)
4. `tests/e2e/newsletter-editor.spec.ts` — 174.8s (16 tests, shard 4)
5. `tests/e2e/pr03.spec.ts` — 132.0s (1 test, shard 5)
6. `tests/e2e/campaign-wizard.spec.ts` — 129.5s (9 tests, shard 1)
7. `tests/e2e/office-mail-screen.spec.ts` — 106.4s (15 tests, shard 4)
8. `tests/e2e/settings-screens-ministry.spec.ts` — 102.3s (37 tests, shard 6)
9. `tests/e2e/lost-words.spec.ts` — 100.7s (22 tests, shard 3)
10. `tests/e2e/community-editor.spec.ts` — 93.2s (4 tests, shard 1)

---

## 2. Projected Balance After LPT Duration-Weighted Sharding

Computed directly by `npx tsx scripts/e2e-shard-plan.ts --mode=table --shards=8,10,12,14,16` across all **479** non-`@phase0-audit` spec files on disk (469 with measured timings + 10 assigned conservative `defaultWeightMs = 29000`: 5 CI-skipped specs + 5 newly added Wave 4 specs):

| Shards (N) | Slowest | Fastest | Spread | Skew | Files/shard (min–max) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 22.03m | 22.03m | 0.00m | 1.000× | 59–61 |
| 10 | 17.63m | 17.62m | 0.00m | 1.000× | 47–49 |
| 12 | 14.69m | 14.68m | 0.01m | 1.000× | 38–41 |
| 14 | 12.59m | 12.59m | 0.01m | 1.001× | 33–35 |
| 16 | 11.02m | 11.01m | 0.01m | 1.001× | 28–31 |

Key gains:
- **At `N = 8` (same runner count):** slowest shard test execution drops from **33.96m → 22.03m** (**−11.93m / −35%**), skew drops from **5.95× → 1.000×**.
- **At `N = 12`:** slowest shard test execution drops to **14.69m** (**−19.27m / −57%** vs baseline shard 1).
- **At `N = 16`:** slowest shard test execution drops to **11.02m** (**−22.94m / −68%** vs baseline shard 1).

Note: `tests/e2e/shard-timings.json` excludes no tests on disk. Any future spec added without a timing entry automatically receives `defaultWeightMs` (29s, p75) and is placed into the lightest shard. Mixed files containing both `@phase0-audit` and non-audit tests are **kept** in the shard pool (verified by `isPhase0AuditOnly()`).

### Track B Integration Snippet (`.github/workflows/ci.yml` — not edited here)

```bash
# Parity gate (run once before/with matrix):
npx tsx scripts/check-e2e-parity.ts --shards 12

# Per shard job i in 1..12:
SPECS=$(npx tsx scripts/e2e-shard-plan.ts --shard="${{ matrix.shard }}/12")
pnpm exec playwright test --grep-invert @phase0-audit $SPECS
```

---

## 3. Audit Item #1 — Phase 0 Audit 4-Way Split Analysis (`tests/e2e/phase0-audit.spec.ts`)

Measured per-group durations extracted from `browser phase 0 audit` in run `52500113130`:

| Group | Tests | Sum of test durations |
| --- | ---: | ---: |
| `phone light` | 95 | **112.7s (1.88m)** |
| `phone dark` | 95 | **112.1s (1.87m)** |
| `desktop light` | 95 | **111.1s (1.85m)** |
| `desktop dark` | 95 | **111.4s (1.86m)** |
| `every todo entry names a page in the audit` | 1 | 0.0s (0.00m) |
| **Total** | **381** | **447.3s (7.46m)** |

Key findings:
- **Zero** individual tests took ≥ 3s (average ~1.18s per page check).
- Playwright reported **`12.8m`** total because it includes **`webServer` startup (~5.3m)**; actual test execution wall clock (`10:29:35Z → 10:37:09Z`) was **7.56m** (job wall clock **14.80m**).
- Splitting into **4 isolated viewport/theme groups** is nearly perfectly balanced (`1.85m–1.88m` test execution each, skew **1.014×**).
- **Critical-path reduction:**
  - Test execution time: **7.46m → 1.88m** (**3.97×** speedup).
  - With cached build / reduced `webServer` startup (~1.5m from Track B): **12.8m → ~3.4m** total Playwright time!
  - Without `webServer` startup reduction (~5.3m per runner): **12.8m → ~7.2m**.
- **Exact `--grep` patterns** (note the spec uses `phone` / `desktop`, not `mobile`):
  1. **phone-light (+ registry todo check):**
     ```bash
     pnpm exec playwright test tests/e2e/phase0-audit.spec.ts --grep "phone light|every todo entry names a page in the audit"
     ```
     (96 tests, ~1.88m test execution)
  2. **phone-dark:**
     ```bash
     pnpm exec playwright test tests/e2e/phase0-audit.spec.ts --grep "phone dark"
     ```
     (95 tests, ~1.87m test execution)
  3. **desktop-light:**
     ```bash
     pnpm exec playwright test tests/e2e/phase0-audit.spec.ts --grep "desktop light"
     ```
     (95 tests, ~1.85m test execution)
  4. **desktop-dark:**
     ```bash
     pnpm exec playwright test tests/e2e/phase0-audit.spec.ts --grep "desktop dark"
     ```
     (95 tests, ~1.86m test execution)
- Total across all 4 groups: `96 + 95 + 95 + 95 = 381` tests, **zero duplicates**, every test ID, assertion, and `todo` registry check preserved. Each group creates its own isolated `.phase0-audit.json` owner session inside its runner.

---

## 4. Audit Item #2 — Wait / `networkidle` / Auth Cooldown Audit

Inspected all four target specs:
1. `tests/e2e/onboarding-first-run.spec.ts` (225.7s, 6 tests)
2. `tests/e2e/back-after-sign-in.spec.ts` (198.0s, 1 test)
3. `tests/e2e/desktop-frame.spec.ts` (78.0s, 1 test)
4. `tests/e2e/phase0-audit.spec.ts` (447.3s, 381 tests)

### Quantified Findings

| File | Location | Wait mechanism | Cost per run | Classification |
| --- | --- | --- | ---: | --- |
| `tests/e2e/onboarding-first-run.spec.ts` | L387 | `page.waitForTimeout(61_000)` | **61.0s** | **Auth OTP cooldown** — server enforces 1 code/min per email |
| `tests/e2e/onboarding-first-run.spec.ts` | L451 | `second.page.waitForTimeout(61_000)` | **61.0s** | **Auth OTP cooldown** — server enforces 1 code/min per email |
| `tests/e2e/onboarding-first-run.spec.ts` | L440 | `setTimeout(done, 3_000)` in `route()` | **3.0s** | **Intentional race test** — holds first `PUT` so later save must win |
| `tests/e2e/onboarding-first-run.spec.ts` | L444 | `first.page.waitForTimeout(800)` | **0.8s** | **Intentional debounce window** — lets held `"Hope Ch"` PUT fire before typing `"Hope Chapel"` |
| `tests/e2e/back-after-sign-in.spec.ts` | L14–19 | `toPass({ timeout: 90_000, intervals: [10_000] })` × 3 deep links | **~180.0s** | **Auth OTP cooldown** — re-signs in with the exact same email 3 times |
| `tests/e2e/desktop-frame.spec.ts` | L21 | `page.waitForTimeout(2_500)` × 12 (`3 sizes × 4 paths`) | **30.0s** | **Fixed settle wait** — guards hydration/layout before `scrollHeight` assertion |
| `tests/e2e/desktop-frame.spec.ts` | L47 | `page.waitForTimeout(1_500)` × `2 schemes × N tabs` | **~24–30s** | **Fixed settle wait** — guards sheet background paint before `elementFromPoint` check |
| `tests/e2e/desktop-frame.spec.ts` | L74 | `page.waitForTimeout(1_500)` × 2 widths | **3.0s** | **Fixed settle wait** — guards responsive resize before checking `[data-phone-more]:visible` |
| `tests/e2e/phase0-audit.spec.ts` | L91 | `page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined)` | ~0–1.2s/page (0 tests ≥ 3s) | **Soft settle wait** — not timing out today, paired with `settleForAxe(page)` (L95) |

### Why No Spec Was Mutated in Track C

Every fixed wait found falls into one of two categories:
1. **Real server-side auth cooldown (~302s combined across just 2 files!):**
   - `onboarding-first-run.spec.ts` (122s) and `back-after-sign-in.spec.ts` (~180s) wait for the genuine 60s email OTP rate-limit cooldown.
   - **Recommended follow-up (separate PR with security review):** do *not* weaken production rate limits. Instead, either add a dedicated E2E-only DB helper in `tests/e2e/helpers/session.ts` that resets/ages the single synthetic test address's `last_sent_at` timestamp in the test DB between sign-ins (only when `E2E` local DB is used), or use separate synthetic addresses where the flow doesn't require the same account. That alone saves **~5 min of CPU time** (and cuts `back-after-sign-in.spec.ts` from **198s → ~18s** and `onboarding-first-run.spec.ts` from **226s → ~104s**).
2. **UI hydration/paint guards (`desktop-frame.spec.ts`, ~57–63s):**
   - Could be replaced with condition-based polling (`expect.poll(...)` checking `scrollHeight <= innerHeight`, non-frame background color, and `toHaveCount(0)`), which is safer than blind `waitForTimeout` — best done in a follow-up PR verified by running `desktop-frame.spec.ts` directly against the live E2E server.
3. **Intentional race/concurrency waits (`onboarding-first-run.spec.ts` L440, L444) and `phase0-audit.spec.ts` L91:**
   - Keep L440/L444 (3.8s total) because they verify save ordering under out-of-order network responses.
   - `phase0-audit.spec.ts` L91 (`networkidle`) is **not** hitting its 10s ceiling in CI (0 tests ≥ 3s). The real win for Phase 0 is the **4-way viewport/theme split** above.
