# Wave 5 — CI performance optimization (3x faster)

**Status:** Approved objective, planning only (29 December 2026). Antigravity implements on this branch after Wave 4. No workflow or test implementation is included in this planning commit. An independent, fresh reviewer must review the exact implementation head; founder approval is required before merge. No deployment, migration, activation, branch-protection change, or new paid runner is authorized.

## 1. Dependency, scope, and evidence

- Wave 4 [#1208](https://github.com/bumbmatei-sys/harvest-v2/pull/1208) independently verified merged into `main` at 2026-12-29 17:50:32 UTC; merge SHA `0497f8a1b8512c9049b3a1b12e73911d76f66fb8`. Branch starts at that exact updated main. Do not edit #1208, #1165, #1120, #1123, #1189 or Dependabot changes. This is the fifth wave of the **launch reliability program**, not the earlier UI pack called Wave 5 (#1190).
- Read the current [handoff](handoff-codex.md), root AGENTS.md, CLAUDE.md, CONSTITUTION.md, and [Wave 4 readiness](../checklists/wave4-beta-readiness.md). Wave 4 acceptance, all product scope, test-only data and launch/activation gates remain unchanged.
- Inspected current `.github/workflows/ci.yml`, `playwright.config.ts`, and `vitest.config.ts`. Main CI already fans out lint, typecheck, unit, build; two separate Postgres RLS shards plus a fail-closed aggregate; eight Chromium shards plus independent phase-0 audit, earlier menus, PWA, Worker startup and trusted-main-only Neon migration coverage. Playwright currently uses one worker and `fullyParallel: false`; Vitest integration files are sequential within a shard. npm package caching and obsolete-PR-run cancellation already exist. Preserve existing non-main draft behavior, main push integrity and manual coverage controls.
- GitHub Actions only. Vercel is not part of Harvest's CI speed target or deployment path; no Vercel change. Other workflows (including WebKit, nightly QA, migration rehearsal, Cloudflare and monitoring) retain their current coverage and triggers. No feature or app-performance refactor.

### Observed starting point (not a controlled benchmark)

| Measurement | Historical Wave 3 [run 52510440018](https://github.com/bumbmatei-sys/harvest-v2/actions/runs/52510440018) | Final Wave 4 [run 52570366914](https://github.com/bumbmatei-sys/harvest-v2/actions/runs/52570366914) |
| --- | ---: | ---: |
| Full run elapsed (creation to final job completion) | Not measured here | 36m 39s |
| Browser 1/8 | 40.6m | 31.6m |
| Browser 5/8 | 38.8m | 36.1m |
| Longest other shard (Wave 4 browser 4/8) | — | 31.1m |
| Fast browser shard 7/8 | 12.3m | 13.7m |
| Slowest RLS shard | 29.9m | 33.8m |
| Phase 0 audit | 34.7m (20.4m checkout anomaly) | 12.9m |
| Build / PWA / Worker startup | — | 6.9m / 5.7m / 9.1m |

Wave 4 run head `a261adcd0737f8b71fda4de49af4822957e2c477`: 19 successful jobs, the existing conditional Neon PR job skipped as designed, no failures or cancellations. Final job ended at 17:40:04 UTC after a 17:03:25 UTC run creation. First runnable jobs started approximately 30–42 seconds after creation. This is a PR-run observation, not the controlled post-merge baseline. The first main CI run [52579050593](https://github.com/bumbmatei-sys/harvest-v2/actions/runs/52579050593) at Wave 4 merge SHA was still running when the plan was written; record its eventual result rather than assuming it.

**Definition of speed:** median end-to-end wall clock on identical workload and comparable runner/concurrency conditions, from workflow creation to the final required result, including setup, required dependency barriers, retries (unchanged), reporting and queue. Separately report runner queue, summed job/runner time, critical path (including dependencies and queue), workflow overhead, and slowest individual jobs. Do not confuse job duration with whole-run wall time.

**Target:** at least 3.0x faster against the measured post-Wave-4 baseline median (roughly 12m 13s from the latest 36m 39s reference, or 13–14 min from the older 41 min reference). Stretch below 10 min if safely demonstrated. These are engineering targets, not promised or measured results.

## 2. Execution tracks, in order

### A — Baseline and parity inventory (first; gate for other tracks)

1. Freeze the Wave 4 merge SHA and compare the candidate at a documented exact SHA with the same application/test workload. Snapshot workflow job names, conditions, required statuses/ruleset names (read-only), test manifests and per-variant expected counts, source guard, typecheck, build, DB replay, RLS/rehearsal, browser flags (including legacy navigation/link-in-bio), phase-0 audit, PWA, Worker startup and Neon behavior. Capture WebKit/nightly/manual runs and their existing schedules without changing them. Determine and retain every baseline skip with its existing condition; do not introduce new skips.
2. Run at least three independent full baseline repetitions **per cache condition** (cold and warm) on exact baseline code; use isolated benchmark runs with matching trigger/runner type, no external traffic, unaffected main/PR required gates, and no secret-bearing workloads on untrusted code. Distinguish PR full CI from trusted-main Neon migration path; never expose protected credentials to PR jobs. Record post-merge main evidence separately. If runner quotas prevent simultaneous repeats, run serially rather than comparing saturated with idle runners.
3. Collect job/step start/end, queue delays, checkout/npm/browser install, Next.js build and startup, fixture bootstrap, RLS/spec runtimes, test IDs, artifact sizes, reporting and reboot/retry data. Use existing JSON reports, job timestamps and targeted per-file timing exports. Never publish sensitive fixture contents, runtime logs containing protected values, secrets or internal security limitations.
4. Save sanitized run IDs, exact commits, manifest hashes and timing summary in an acceptance report; quantify cold/warm median and range/tail (with small N report max; do not imply statistically reliable p95). Identify bottlenecks and hand the measured data to tracks B–D before altering scheduling.

### B — Browser scheduling and actual isolation

- Use past successful **per-file/project/variant elapsed durations**, not just case counts, for deterministic longest-first time-weighted shard packing. Keep a file's serial dependencies together. Use a simple balanced bin-packing plan; cold/new/renamed files receive conservative weights and cannot disappear. Compare current 8 bins, 10 and 12; adjust based on measured critical path, memory, CPU and queue. Keep audit and earlier-menu coverage with the existing flags, selectors and all intentional cross-variant repeats; no duplicate accidental execution or lost tests. Retain reports, failure screenshots, test count outputs and fail-on-flaky behavior. If splitting audit is faster, preserve all cases and named status semantics.
- Pilot 2 workers, then 3 only if genuinely beneficial. Audit shared state before enabling parallelism. `scripts/e2e-server.ts` currently boots a disposable app + database + fake storage; a new worker alone does not necessarily isolate these. Prefer independent per-worker server, database or rigorously equivalent isolated per-worker fixtures, unique storage/mailboxes/ports/temp dirs, service instances, seeded tenants/accounts and test namespace, deterministic teardown and no cross-worker reads or mutations. Keep tests that need shared serial state serial or in a dedicated isolated bin. Do not turn on `fullyParallel` globally without proof of compatibility. No automatic retries, timeout changes, weakened assertions or hidden failures.
- Exercise fixture isolation with intentional parallel conflict/cleanup checks; rerun Wave 4's state-sensitive scenarios and concurrent entitlement/ads claims under the same semantics, including test order changes where safe. Compare manifest/test outcomes exactly. If 2 or 3 workers increase flakes, CPU/memory pressure or queue, keep the last proven safe setting, publish reason, and optimize shard balance instead.
- Treat runner counts as a finite budget. Determine available job concurrency at execution and reserve capacity for RLS/quality/startup/other PRs. More shards can lengthen total CI once jobs queue; model both critical path and queue and measure whole runs.

### C — Database, RLS and rehearsal

- Benchmark expanding from two RLS shards to four, or more only when isolation and actual runner availability support it; balance by integration file time and preserve order-sensitive groups. Every shard keeps a fresh isolated disposable PostgreSQL instance and all existing fixture setup. Do not share mutable DB state between shards; keep `fileParallelism: false` unless equivalent isolation is independently demonstrated. Reuse migration infrastructure, not mutable database snapshots unless separately proven equivalent to a fresh replay and existing checks remain intact.
- Keep migration monotonic order verification against PR base, apply and idempotent replay, rehearsal, real Postgres RLS/permission/cross-tenant and Wave 4 concurrency tests (0433/0434), same test roles, runtime flags and assertion semantics. Preserve the existing conditional trusted-main/manual Neon path, reviewed SHA check, migration-only boundary, branch cleanup and main push gating; no production DB.
- Preserve the required aggregate check name **migrations and RLS**: all expected shards and required rehearsal must be present and successful. A missing, skipped, failed or cancelled required shard fails the gate. Check each currently required context before changing the matrix; do not rename, relax or remove any required status; if a safe compatibility mapping cannot preserve it, stop for founder decision rather than modifying branch protection. Test aggregate failure cases (missing report, explicitly failed shard, cancelled/partial matrix). Keep per-shard diagnostics.

### D — Build, dependency and infrastructure optimization

- Evaluate building once per **compatible** exact-commit build configuration and distributing verified artifacts to legitimate consumers. Map Node/OS/arch, lockfile, generated files, build tool versions, environment and feature flag fingerprint, especially browser production vs development baseline, legacy flags, PWA, Cloudflare Worker-specific build. Reuse only if the resulting build semantics are identical; separate artifacts for incompatible configs. Inspect build-time vs runtime fixture variables and avoid baked-in per-run credentials/state; preserve standalone build validation, PWA assertions, actual Worker startup budget and pinned Cloudflare tooling. Benchmark overhead to build/upload/download vs parallel independent builds; do not add a serial barrier when it slows total workflow.
- Bind any reusable artifact to exact source checkout and config/toolchain/lockfile digest; verify integrity and origin before use. Scope artifacts/caches to appropriate trust level and run, no public exposure of credentials or private data, no stale hits, no untrusted PR artifacts/cache consumption by privileged or trusted-main jobs. No secrets in bundle/cache, no cache of mutable database/session/runtime state. Fail closed on missing/corrupt/mismatched artifacts; use original isolated full build as an explicit measured fallback only where it preserves checks.
- Improve Next.js incremental compile caching only for safe build cache paths, correct dependency/input invalidation and no sensitive outputs. Keep existing npm cache and reproducible lockfile install; investigate duplicated install/setup with timings before adding caches. Do not bypass installation/validation just on a cache hit. Compare checkout latency (including historical anomaly), browser installation, artifact compression/upload volume and fixture startup; retain diagnostics/screenshots and full content needed for failure triage. No product dependency upgrade, test environment behavior change, unapproved runner spend, or workflow-provider switch.
- Coordinate shared CI edits through one owner and measure one optimization at a time; don't overlap current roadmap/dependabot work. When main advances, reconcile the branch and re-run full comparison on a matching baseline rather than combining unrelated source changes.

## 3. Mandatory guardrails and acceptance

All of these are hard requirements. Performance gains never substitute for quality evidence.

- Preserve every existing test and assertion, enabled variant, logical gate and required status; no deletion, weakening, quarantining, new skip or selective PR checks. Compare stable IDs (path, project, full title, variant and repetition), counts and expected status sets, not just totals; include existing deliberate duplicates in separate configurations. No change to retries/timeouts/flake policy; no tolerance for newly flaky or hidden failures. Keep all existing required checks and fail-closed behavior on missing results/errors/cancellation. Any newly added harness/meta-tests are separately accounted for.
- No changes to branch protection, production data, deployment, scheduled provider work, migrations in production, feature activation, product scope or security posture. Follow existing synthetic-only and permission boundaries. Existing launch rules still apply. No paid runners, increased billed storage/minutes or other extra spend without explicit founder approval. The repository is currently public; report actual runner-minute and expected future private-repository resource implications (current handoff flags build memory on private runners). Do not rely on permanently free minutes or unlimited concurrency.
- Benchmark candidate with **at least three independent complete cold runs and three complete warm runs**, matched to the baseline per cache condition, same workload and equivalent runner/concurrency conditions. All applicable CI checks must be green on exact final candidate head. Do not present handpicked fastest runs. Record run URLs, commit SHA, workload manifest/count/hash, individual elapsed/queue/job durations, median/range, slowest critical path, total runner minutes, peak resource/fixture checks, artifacts/retention, failure/flake counts and projected cost. Rerun after changes invalidating evidence. If baseline conditions are not reproducible, state limitation and do not claim a speed ratio without comparable evidence.
- Acceptance table: baseline cold/warm median, candidate cold/warm median, ratios baseline/candidate, max/tail, outcome parity, queue, runner time/cost, risk, and per-track attribution. Aim for 3x on both comparable full runs; <10 min stretch. If 3x is not safely possible, document proven maximum, residual bottleneck and alternatives for founder decision; never compromise tests to clear a numerical target.
- Independent fresh reviewer (not the implementer) verifies exact final head, full diff, test ID parity, reports, isolation, cache provenance, aggregate failure behavior, required contexts and cost. Record MERGE-OK or changes requested with exact SHA and evidence. Do not merge automatically. Founder separately approves merge.

## 4. Rollback, ownership and handoff

Owner: Antigravity implementation; separate reviewer for exact-head review; founder for decisions and merge. Keep optimizations separable and reversible, with original workflow known-good at Wave 4 merge SHA. If regression/flake/coverage mismatch or cache trust issue occurs, stop that experiment, revert the affected change in its branch (no force push), restore original matrix with its original checks and repeat the full suite. No emergency bypass, selective check, branch-protection weakening or production work. Record CI failure evidence before rollback. The current plan PR is a doc-only starting point; implementation and benchmarks remain pending.

## 5. Constitutional review (proposal, not sign-off)

Applicable checklist: [constitutional PR review](../governance/constitutional-pr-review.md). Articles 3, 11, 15, 17–20 apply directly: reuse existing CI, evidence before claims, privacy/security and reliability before speed, no unnecessary complexity or new costs. Review statuses below describe planning evidence only, not implementation approval.

| Criterion | Status / evidence |
| --- | --- |
| Mission | Pass for proposal: faster reliable iteration for the ministry product team, founder-approved goal. |
| Existing functionality | Pass for proposal: current Actions, Playwright, Vitest, reports and Postgres are reused. |
| Integration / architecture | Unreviewed implementation: maintain one existing CI and exact-head contract; no competing pipeline or product domain changes. |
| Simplicity | Unreviewed implementation: select lowest-complexity safe improvements; reject overhead without measured benefit. |
| Cross-device | N/A for doc-only infrastructure plan; existing mobile/desktop/browser checks retained, not newly verified. |
| Performance | Unreviewed candidate; observed baseline above, benchmark required. |
| Privacy/security | Unreviewed implementation: synthetic-only, trust boundaries, fail-closed gates and exact parity required. |
| Sustainability | Unreviewed implementation: runner quota, cost and future private-runner readiness measured before approval. |
| Evidence | Pass for proposal: verified merge, exact run IDs and current config; implementation evidence pending. |

No new UI, domain data or product behavior in the plan; applicable runtime verification, migration/rollback and independent review remain pending until implementation. No activation or release decision is made here.
