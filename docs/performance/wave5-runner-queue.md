# Wave 5 Track E: GitHub Actions Runner Queue Optimization

**Date:** 2026-12-29  
**Branch:** `wave5/track-runner-queue`  
**Scope:** `.github/dependabot.yml`, `docs/performance/wave5-runner-queue.md` (no changes to `.github/workflows/ci.yml`, which is owned by Track B)

## 1. Runner Concurrency Allowance

- **Repository visibility:** `bumbmatei-sys/harvest-v2` is **PUBLIC** (`gh repo view bumbmatei-sys/harvest-v2 --json visibility` → `PUBLIC`).
- **GitHub-hosted runner allowance (Free plan):** **20 concurrent jobs** maximum for standard Linux/Windows GitHub-hosted runners across the account (macOS runners cap at 5; this repository uses `ubuntu-latest` exclusively).
- **Observed peak concurrency (verified via `gh api`):**
  - **Run `52500113130`** (`push` to `main`, `2026-12-29T10:22:18Z` → `11:04:29Z`, uncontested): **19 concurrent runner jobs** at `2026-12-29T10:22:41Z` (20 total jobs; `migrations and RLS` waits for `database` shards).
    - Queue wait per job: **0.10–0.37 min** (~6–22 seconds).
    - Total wall-clock duration: **~42 min** (longest job: `browser 1/8` at 42.02 min).
  - **Run `52523064522`** (`pull_request` on `launch/wave-4-final-acceptance`, `2026-12-29T12:43:03Z` → `15:05:18Z`, congested): **17 concurrent runner jobs** at `2026-12-29T14:38:04Z` (20 total jobs; `Neon migrations` skipped on PR, `Worker startup` and `browser 2/8` did not overlap all 16 other parallel jobs at that instant, and `migrations and RLS` ran at `15:05:14Z`).
    - Queue wait for the bulk of parallel jobs: **114.73–115.00 min**.

## 2. Peak Concurrency Across All Workflows & Jobs

All workflow definitions in `.github/workflows/` run on `ubuntu-latest`.

### Primary CI (`.github/workflows/ci.yml`)

| Job / Matrix | Trigger condition | Jobs | Runs in parallel? |
| --- | --- | ---: | --- |
| `quality` (`lint`, `typecheck`, `test`, `build`) | Always (unless `inputs.pr_number` is set) | 4 | Yes |
| `database` (`migrations and RLS 1/2`, `2/2`) | Non-draft PR (or PR into `main`) / `main` | 2 | Yes |
| `database_result` (`migrations and RLS`) | `needs: database` | 1 | No (sequential gate) |
| `browser_earlier_menu` (`browser earlier menus (HARVEST_UNIFIED_NAV=disabled)`) | Non-draft PR (or PR into `main`) / `main` | 1 | Yes |
| `browser` (`browser 1/8`–`8/8`, `browser phase 0 audit`) | Non-draft PR (or PR into `main`) / `main` | 9 | Yes |
| `browser` (`workflow_dispatch`, `browser_repetitions: '3'`) | Manual dispatch only | 27 | Yes |
| `pwa` (`build and PWA`) | Non-draft PR (or PR into `main`) / `main` | 1 | Yes |
| `worker-startup` (`Worker startup`) | Non-draft PR (or PR into `main`) / `main` | 1 | Yes |
| `neon` (`Neon migrations`) | `refs/heads/main` push or manual `pr_number` | 1 | Yes |

- **Single `main` push peak simultaneous:** **19 jobs** (4 + 2 + 1 + 9 + 1 + 1 + 1; `migrations and RLS` runs after `database`).
- **Single full PR peak simultaneous:** **18 jobs** (same as `main`, without `Neon migrations`).
- **Single draft PR (base != `main`):** **4 jobs** (`quality` only).
- **Manual dispatch with `browser_repetitions: '3'`:** **37 jobs** simultaneous (exceeds the 20-runner cap by 17 jobs on its own).

### Other Workflows in `.github/workflows/`

| Workflow | Trigger | Jobs | Peak simultaneous |
| --- | --- | ---: | ---: |
| `cf-production.yml` | `workflow_dispatch` (`main` only) | `build` → `deploy`, or `rollback` | 1 |
| `cf-staging.yml` | `workflow_dispatch` (`main` only) | `deploy staging` or `rollback staging` | 1 |
| `map-tiles-upload.yml` | `workflow_dispatch` (`main` only) | `upload` | 1 |
| `migration-rehearsal.yml` | `workflow_dispatch` | `rehearse` | 1 |
| `qa-nightly.yml` | `workflow_dispatch` (`main` only) | `walkthrough` | 1 |
| `uptime-staging.yml` | `schedule: "7,37 * * * *"` & `workflow_dispatch` | `check` (~20–30 s) | 1 |
| `webkit.yml` | `workflow_dispatch` & push to `claude/u01-webkit` | `iphone`/`safari` × `1`/`2` | 4 |

### Contention Scenarios vs. 20-Runner Allowance

| Scenario | Simultaneous jobs queued | Ratio vs. 20-runner limit |
| --- | ---: | ---: |
| 1 `main` push | 19 | 0.95× (fits, 1 slot free) |
| 1 full PR + `uptime-staging` | 19 | 0.95× (fits, 1 slot free) |
| 1 `main` push + 1 full PR | 37 | 1.85× (17 queued) |
| 1 `main` push + 2 full PRs | 55 | 2.75× (35 queued) |
| **Wave 4 incident (1 `main` + 11 Dependabot PRs + 1 Wave 4 PR)** | **235** | **11.75× (215 queued)** |
| **After Track E (1 overnight Dependabot PR alone)** | **18** | **0.90× (fits, 2 slots free)** |

## 3. Confirmed Wave 4 Queue Congestion Evidence

On **2026-12-29**, all three Dependabot ecosystems were configured for `monday 06:00 UTC` with combined limits of `5 + 3 + 3 = 11` open PRs. When they fired immediately after the Wave 3 merge on `main`:

| Time (UTC) | Event | Run ID(s) |
| --- | --- | --- |
| `12:18:51Z` | `push` to `main` (Wave 3 merge; took ~2h 19m wall-clock vs ~42m uncontested) | `52519024327` |
| `12:18:55Z`–`12:18:56Z` | All 3 Dependabot dynamic updates launched at once (`npm` `/`, `npm` `/cloudflare/tooling`, `github-actions` `/`) | `52519036640`, `52519036739`, `52519037670` |
| `12:22:45Z`–`12:29:14Z` (**6m 29s**) | **11 Dependabot PRs** opened and queued full CI runs simultaneously | `52519682632`–`52520751166` |
| `12:43:03Z` | Wave 4 PR (`launch/wave-4-final-acceptance`) CI created | `52523064522` |
| `13:49:31Z` | First job started (`Worker startup`, **66.45 min** queue wait) | `52523064522` |
| `14:28:55Z` | Second job started (`browser 2/8`, **105.85 min** queue wait) | `52523064522` |
| `14:37:47Z`–`14:38:11Z` | `main` run finished (`14:37:58Z`) and 10 Dependabot runs were cancelled | `52519024327` + 10 Dependabot runs |
| `14:37:48Z`–`14:38:04Z` | Remaining 16 parallel jobs of Wave 4 PR started (**114.73–115.00 min** queue wait) | `52523064522` |
| `15:05:18Z` | Wave 4 run `52523064522` cancelled (superseded by `52548110041` created at `15:04:46Z`) | `52523064522` |

### Job-Level Queue Wait Breakdown — Run `52523064522`

- `build and PWA`: **115.00 min** wait (6.10 min runtime)
- `typecheck`: **114.97 min** wait (2.37 min runtime)
- `migrations and RLS 2/2`: **114.93 min** wait (27.03 min, cancelled)
- `browser 5/8`, `browser 4/8`: **114.90 min** wait
- `migrations and RLS 1/2`: **114.88 min** wait
- `browser 6/8`, `browser 3/8`, `browser phase 0 audit`: **114.87 min** wait
- `browser 8/8`: **114.85 min** wait
- `browser 7/8`, `lint`, `test`: **114.83 min** wait
- `browser 1/8`, `browser earlier menus (HARVEST_UNIFIED_NAV=disabled)`: **114.82 min** wait
- `build`: **114.73 min** wait
- `browser 2/8`: **105.85 min** wait
- `Worker startup`: **66.45 min** wait
- `migrations and RLS` (gate job, waited on `database` shards): 0.13 min wait

## 4. Dependabot Mitigation Implemented (`.github/dependabot.yml`)

| Ecosystem | Directory | Before | After | Group (`minor` + `patch` only) | Preserved labels |
| --- | --- | --- | --- | --- | --- |
| `npm` | `/` | Mon `06:00 UTC`, limit `5` | **Tue `03:00 Europe/Bucharest`**, limit **`1`** | `npm-minor-and-patch` | `dependencies`, `security` |
| `npm` | `/cloudflare/tooling` | Mon `06:00 UTC`, limit `3` | **Thu `03:00 Europe/Bucharest`**, limit **`1`** | `cloudflare-minor-and-patch` | `dependencies`, `cloudflare` |
| `github-actions` | `/` | Mon `06:00 UTC`, limit `3` | **Sat `03:00 Europe/Bucharest`**, limit **`1`** | `github-actions-minor-and-patch` | `dependencies`, `ci` |

- **Peak routine PR reduction:** `5 + 3 + 3 = 11` simultaneous PRs (~198 CI jobs) → **max 1 PR per scheduled day** (~18 CI jobs), fitting cleanly inside the 20-runner budget.
- **Major upgrades isolated:** Each group restricts `update-types` to `["minor", "patch"]`, so major version bumps remain separate PRs and are queued one at a time by `open-pull-requests-limit: 1`.
- **Security updates remain immediate:** In Dependabot, `open-pull-requests-limit` applies **only to version updates**. Dependabot security updates bypass this limit and are never delayed or disabled.

## 5. Safe Scheduling Recommendations (No Coverage or Frequency Loss)

- **GitHub Actions limitation:** GitHub Actions does **not** support native job priority scheduling on GitHub-hosted runners. `concurrency` groups can cancel or queue runs within the *same* group, but cannot promote `main` runs ahead of PR or Dependabot jobs. Preventing bursts at the trigger source (as done here for Dependabot) is the primary free control.
- **Keep `uptime-staging.yml` as-is:** Its `7,37 * * * *` schedule is already offset away from `:00`/`:30` and consumes only 1 runner for ~20–30 seconds.
- **Schedule future background/nightly runs off-peak and away from Dependabot windows:** If `qa-nightly.yml`, `webkit.yml`, or `migration-rehearsal.yml` are ever given a cron schedule, run them overnight in `Europe/Bucharest` on **Mon / Wed / Fri / Sun** (or offset away from **Tue / Thu / Sat `03:00 Europe/Bucharest`**) with off-hour minutes (e.g., `:17` or `:43`) to preserve full frequency and coverage without colliding with Dependabot CI runs.
- **Use draft PRs for WIP targeting non-`main` branches:** Draft PRs not targeting `main` run only `quality` (4 jobs) rather than the full 18-job suite, saving 14 runner slots per push while preserving full checks on PRs into `main` and merges to `main`.
- **Avoid unnecessary `browser_repetitions: '3'` runs during active PR windows:** A single 3× dispatch queues 37 concurrent jobs (1.85× the runner cap); run it overnight or when `main` and PR queues are idle.

## 6. Guardrails Preserved

- **Zero paid runners**
- **Zero self-hosted runners**
- **Zero disabling or delaying of Dependabot security updates**
- **Zero cancelling of valid `main` runs or unrelated PRs**
- **Zero changes to `.github/workflows/ci.yml`** (owned by Track B)
