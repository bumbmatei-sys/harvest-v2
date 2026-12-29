# Wave 5 Track B — Shared Builds, Caching, `npm ci` & Barrier Timing Notes

Covers Audit items **#4** (`npm ci --prefer-offline`) and **#5** (shared build artifacts, trust boundaries, and barrier timing).

## Summary of Changes

1. **Opt-in fail-closed `E2E_SKIP_BUILD=1` (`scripts/e2e-server.ts`)**
   - When `E2E_SKIP_BUILD=1` and `E2E_SERVER=production`, `e2e-server.ts` verifies that `.next/e2e/BUILD_ID` exists, is non-empty, and matches `/^[A-Za-z0-9._-]+$/`, and that `.next/e2e/build-manifest.json` exists and parses as JSON. It fails loudly before starting Postgres/storage if any check fails, and skips `npm run build` to proceed straight to `next start`.
   - `await import("./generate-offline")` still runs before `next start` because `public/offline/*` artifacts are not committed.
   - When `E2E_SKIP_BUILD` is unset, existing behavior is unchanged.

2. **Build Once per Compatible Config (`.github/workflows/ci.yml`)**
   - **`e2e_build` (`E2E production build`)**: compiles `.next/e2e` once per commit with the exact E2E production environment (`E2E_SERVER=production NODE_ENV=test HARVEST_ENV=test HARVEST_E2E_MOCK_EMAIL=1 NEXT_PUBLIC_MAP_TILES=/map-dev/city.pmtiles DATABASE_URL=postgresql://unused:unused@127.0.0.1:5432/harvest_test`), verifies `BUILD_ID` + `build-manifest.json`, writes `.next/e2e/SHA256SUMS`, and uploads `next-e2e-build-${{ github.sha }}` (excluding `.next/e2e/cache/**`, `retention-days: 1`, `if-no-files-found: error`, `include-hidden-files: true`).
   - **`browser` (8 shards + `browser phase 0 audit`)** and **`browser_earlier_menu` (`browser earlier menus (HARVEST_UNIFIED_NAV=disabled)`)**: depend on `e2e_build` with `!cancelled()` (matching `pwa`) so if `e2e_build` fails, required browser checks fail closed during artifact download instead of being skipped (which GitHub treats as passed). Therefore, `E2E production build` does **not** need a separate branch-protection rule. In production mode they download `next-e2e-build-${{ github.sha }}` into `.next/e2e`, verify `test -s .next/e2e/BUILD_ID && sha256sum -c .next/e2e/SHA256SUMS`, and run with `E2E_SKIP_BUILD=1`.
   - **`workflow_dispatch` with `browser_mode=baseline`**: skips `e2e_build` and skips artifact download/verification; `browser` runs with `E2E_SERVER=development` and `E2E_SKIP_BUILD=''` as before, and `browser_earlier_menu` keeps `E2E_SERVER=production` with `E2E_SKIP_BUILD=''` so it builds locally without downloading the production artifact.
   - **`quality` (`build`) -> `pwa` (`build and PWA`)**: `build` verifies `.next/BUILD_ID` + `.next/build-manifest.json`, writes `.next/SHA256SUMS`, and uploads `next-build-${{ github.sha }}` (excluding `.next/cache/**`, `retention-days: 1`, `if-no-files-found: error`, `include-hidden-files: true`). `pwa` depends on `quality` (`!cancelled()` so an unrelated lint/test failure does not mask `build and PWA`, and a failed `build` fails closed on download), downloads `.next`, verifies `SHA256SUMS`, runs `npm run generate:offline`, and runs `npm run test:pwa` without running a duplicate webpack build.
   - **`worker-startup` (`Worker startup`)**: kept separate because `scripts/cf-build.sh` compiles with `HARVEST_WORKER_BUILD=1` and distinct OpenNext server chunking (`maxInitialRequests: Infinity`, `maxAsyncRequests: Infinity`, `minSize: 1000`).

3. **Safe `actions/cache@v4` Configuration**
   - `.next/cache` in `quality` (`matrix.check == 'build'`) keyed on `next-cache-${{ runner.os }}-node24-${{ hashFiles('package-lock.json') }}-${{ hashFiles('next.config.ts') }}` with progressive `restore-keys`.
   - `.next/e2e/cache` in `e2e_build` keyed on `next-e2e-cache-${{ runner.os }}-node24-${{ hashFiles('package-lock.json') }}-${{ hashFiles('next.config.ts') }}` with progressive `restore-keys`.
   - `~/.cache/ms-playwright` in `browser_earlier_menu`, `browser`, and `pwa` keyed on `playwright-${{ runner.os }}-${{ hashFiles('package-lock.json') }}` with `restore-keys: playwright-${{ runner.os }}-`.
     - On cache miss (`cache-hit != 'true'`), runs `npx playwright install --with-deps chromium` (with 30s retry).
     - On cache hit (`cache-hit == 'true'`), still runs `npx playwright install-deps chromium` (with 30s retry) because OS shared libraries are not stored in `~/.cache/ms-playwright`.
   - `cloudflare/tooling` npm download cache in `worker-startup`: `actions/setup-node@v4` passes both `package-lock.json` and `cloudflare/tooling/package-lock.json` in `cache-dependency-path` so `~/.npm` holds tarballs for both `npm ci` calls.

4. **Audit Item #4 — `npm ci --prefer-offline --no-audit --no-fund`**
   - Applied to all `npm ci` steps in `.github/workflows/ci.yml` and to `npm ci --prefix cloudflare/tooling` in `scripts/cf-build.sh` (keeping `--ignore-scripts`).
   - Preserves strict `package-lock.json` integrity verification while skipping redundant registry metadata, audit, and funding network round-trips.

## Artifact Trust Boundary (Audit Item #5)

- Every build artifact (`next-e2e-build-${{ github.sha }}` and `next-build-${{ github.sha }}`) is **run-scoped only**: uploaded via `actions/upload-artifact@v4` and consumed via `actions/download-artifact@v4` **within the same workflow run** and keyed by `${{ github.sha }}`.
- Artifacts are **never** downloaded across pull requests, branches, or runs, and **never** consumed by privileged jobs: the `neon` job (which holds `NEON_API_KEY` / `NEON_PROJECT_ID`) runs only from `main` and downloads no artifacts.
- `retention-days: 1` limits storage footprint while keeping same-run reruns working cleanly.
- Every producer writes `SHA256SUMS` for `BUILD_ID` and `build-manifest.json`, and every consumer verifies `test -s .../BUILD_ID && sha256sum -c .../SHA256SUMS` before executing.
- All workflow jobs keep `permissions: contents: read` (except `neon`, which adds `pull-requests: read` only).

## Serial Barrier vs. Parallel Compute Trade-Off (Audit Item #5)

Before Wave 5:
- Each of the 9 `browser` matrix jobs (`1/8`–`8/8` + `browser phase 0 audit`) and `browser earlier menus` ran its own ~5.3-minute Next.js production webpack build (10× parallel builds, ~53 runner-minutes of duplicate compile per PR run, plus peak CPU/memory contention across concurrent runners).
- `build and PWA` ran a second ~5.3-minute `.next` webpack build duplicating `quality` (`build`).

After Wave 5:
- **Serial barrier added for E2E**: `e2e_build` (~5.3 min cold, faster with warm `.next/e2e/cache`) + artifact upload (~10–25 s) + per-shard download & checksum verify (~5–15 s) runs before `browser` and `browser_earlier_menu` start.
- **Compute saved**: eliminates **9 duplicate `.next/e2e` builds** per PR run (10 builds → 1 build; ~47+ runner-minutes saved per single-repetition PR run, and 3× that when `browser_repetitions=3`).
- **Serial barrier added for PWA**: `pwa` waits for `quality` (`build`) + `.next` upload/download (~10–25 s) instead of running a duplicate ~5.3-minute build in parallel. Since `browser` already runs much longer than `quality` + `pwa`, `pwa` waiting on `quality` adds zero wall-clock time to the critical path while cutting ~5 runner-minutes.
- **Critical-path note**: Total wall-clock time for browser shards is governed by `e2e_build` (warm cache) + download + longest shard, rather than every shard paying full cold webpack compile + Playwright download. Track C's duration-weighted sharding will further reduce the longest-shard tail in the next step.

## Preserved Required Check Names

No required check name was renamed, dropped, or weakened:
- `migrations and RLS`
- `lint`
- `typecheck`
- `test`
- `build`
- `build and PWA`
- `Worker startup`
- `browser earlier menus (HARVEST_UNIFIED_NAV=disabled)`
- `browser phase 0 audit`
- `browser */*`
