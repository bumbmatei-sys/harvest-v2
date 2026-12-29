# Wave 5 Track A — Postgres Template DB & Vitest Import Profile

Date: 29 December 2026  
Branch: `wave5/track-db-template` (based on `origin/main` @ `0497f8a1`)  
Audit items: **#7** (Postgres Template DB vs full replay + double-`migrate` no-op) and **#3** (Vitest import overhead)

---

## 1. Audit Item #7 — Embedded Postgres Migration vs Template DB Benchmarks

All timings below were measured directly on this VM against real `embedded-postgres` with **403 migrations** (`drizzle/meta/_journal.json`).

| Operation | Measured Time (ms) | Notes |
| --- | ---: | --- |
| `embedded.initialise()` | 6,745.41 | One-time `initdb` for benchmark cluster |
| `embedded.start()` | 74.79 | Server start |
| **1st `migrate()` (cold server)** | **8,336.14** | Full 403-migration replay |
| **2nd `migrate()` (cold server, no-op)** | **39.75** | 0.48% of 1st migrate |
| `ALTER DATABASE ... IS_TEMPLATE true` | 9.82 | Mark template after closing template connections |
| **`CREATE DATABASE ... TEMPLATE` (clone 1)** | **605.50** | ~12.7× faster than warm full replay |
| **`CREATE DATABASE ... TEMPLATE` (clone 2)** | **613.72** | ~12.5× faster than warm full replay |
| **`CREATE DATABASE ... TEMPLATE` (clone 3)** | **813.23** | ~9.4× faster than warm full replay |
| **1st `migrate()` (warm server)** | **7,664.56** | Full 403-migration replay on already-running server |
| **2nd `migrate()` (warm server, no-op)** | **18.54** | 0.24% of 1st migrate |
| `DROP DATABASE` (clone 1) | 31,996.62 | Observed on this VM right after 3 consecutive clones |

### Key Conclusions

1. **Double-`migrate` is negligible:** The idempotency replay takes **18.54–39.75 ms** (~0.24–0.48% of the first migrate). Keeping it in the template build preserves the idempotency check at virtually zero cost.
2. **Template cloning is ~9.4×–12.7× faster than full replay:** **605.50–813.23 ms** vs **7,664.56–8,336.14 ms** per database.
3. **Eligibility across the integration suite (`tests/integration/`):**
   - Total `*.test.ts` files: **413**
   - Files with `before*Migration` hooks (stay on full replay): **47**
   - Files with `migrationOwner: false` (stay on full replay): **17**
   - Files eligible for template cloning when `TEST_DATABASE_URL` is set: **349**

### Implementation (`tests/integration-template-setup.ts` + `vitest.config.ts` + `tests/database.ts`)

> **Why not a per-module `templateCache`?** Under Vitest's default `forks` pool with `isolate: true`, each test file runs in its own OS process / module graph. A module-level cache would create ~349 separate template DBs (one per file — a net slowdown for single-fixture files), and `process.once("beforeExit")` does not reliably fire on Vitest worker termination, risking leaked template DBs and roles on a reused Postgres server.

Instead, the template lifecycle runs at the **Vitest run level**:

- **Shared `globalSetup` / teardown (`tests/integration-template-setup.ts`, registered on the `integration` project in `vitest.config.ts`):**
  - Runs **once** before all integration test files when `process.env.TEST_DATABASE_URL` is set and `process.env.HARVEST_TEST_NO_TEMPLATE !== "1"`.
  - Creates a single template DB (`harvest_template_<pid>_<rand>`) owned by a restricted role (`hc06b_owner_<rand>`, `NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`), runs `migrate()` twice, resets role, closes the template connection, and marks `IS_TEMPLATE true`.
  - Writes `{ adminURL, templateName, ownerRole }` to a temporary JSON file and exports its path via `process.env.HARVEST_TEST_TEMPLATE_FILE` for all worker processes.
  - Deterministically unmarks `IS_TEMPLATE false`, runs `DROP DATABASE IF EXISTS ... WITH (FORCE)`, drops the owner role, and removes the temp metadata directory in `globalSetup`'s returned teardown function after all test files complete.
- **Activation guard in `tests/database.ts`:** Clones from the shared template only when:
  - `process.env.TEST_DATABASE_URL` is set, **and**
  - `process.env.HARVEST_TEST_NO_TEMPLATE !== "1"`, **and**
  - no `before*Migration` hook is passed, **and**
  - `(options.migrationOwner ?? true)` is `true` (default restricted owner mode), **and**
  - `process.env.HARVEST_TEST_TEMPLATE_FILE` exists and its `adminURL` matches `adminURL` (standalone runs outside Vitest `globalSetup` safely fall back to full replay without leaking a template DB).
- **Per-fixture clone:** `CREATE DATABASE harvest_test_<rand> TEMPLATE <templateName> OWNER <ownerRole>`, returning `migrationOwner` equal to that shared restricted owner role name. `close()` drops only the cloned database (never the shared template owner role).
- **Cross-file role grant hygiene:** `tests/integration/qa-seed.test.ts` is the only integration test that executes `GRANT harvest_app TO ${fixture.migrationOwner}`; it now revokes that grant in `afterAll` so no grant can bleed into subsequent files sharing the template owner role.
- **Rollback / A/B switch:** Set `HARVEST_TEST_NO_TEMPLATE=1` to skip `globalSetup` template creation and force the exact full replay path.

---

## 2. Audit Item #3 — Vitest Module Import Profiling

### Cold Module Import Breakdown (`npx tsx -e ...`)

Measured individually inside Node.js (`v22.23.5`) with `tsx`:

| Module | Measured Time (ms) | Size / Detail |
| --- | ---: | --- |
| `node:crypto`, `fs/promises`, `os`, `path`, `net` | 0.88 | Built-in Node modules |
| `drizzle-orm/node-postgres/migrator` | 6.90 | Migrator helper |
| `embedded-postgres` | 26.00 | Loaded previously even with `TEST_DATABASE_URL` |
| `pg` | 44.95 | Postgres driver |
| `./drizzle/meta/_journal.json` | 166.44 | 59 KB, 403 entries |
| `drizzle-orm/node-postgres` | 1,061.93 | Drizzle ORM runtime |
| `./src/db/schema` | 1,069.64 | **580 KB / 7,066 lines** of table/index/FK builders |

### Vitest Unit Baseline

Single-file run (`npx vitest run tests/unit/restricted-owner-default.test.ts --reporter=verbose`, Vitest `v5.1.0`):

- `Duration 214ms (transform 52%, tests 25%, import 17%, worker 6%)`

### Structural Findings

1. **`src/db/schema.ts` (580 KB / 7,066 lines)** and **`drizzle-orm/node-postgres`** dominate module initialization cost (~1,069.64 ms and ~1,061.93 ms cold under `tsx`). Across `tests/integration/`, there are **285** `from ".../src/db/schema"` imports, plus `tests/database.ts` itself imports `* as schema from "../src/db/schema"` for `drizzle(pool, { schema })`.
2. **`embedded-postgres` (26.00 ms)** was eagerly imported at the top of `tests/database.ts` even when `TEST_DATABASE_URL` was set. Six standalone upgrade tests (`campaign-wizard-migration-owner.test.ts`, `hc05-migration-owner-upgrade.test.ts`, `hc03-migration-owner-upgrade.test.ts`, `hc07-migration-owner-upgrade.test.ts`, `connect-landing-upgrade.test.ts`, `docs-migration-owner-upgrade.test.ts`) also import `embedded-postgres` directly because they always own their own cluster.
3. **`./drizzle/meta/_journal.json` (59 KB / 403 entries, 166.44 ms cold under `tsx`)** is eagerly imported by `tests/database.ts` solely to expose `migrationCount` and `entryBefore()`.
4. **Safe code change applied in Track A:** Switched `embedded-postgres` in `tests/database.ts` to a type-only import plus dynamic `await import("embedded-postgres")` inside the `!adminURL` branch so `TEST_DATABASE_URL` runs never load `embedded-postgres`.
5. **Larger future opportunities (not changed here to avoid broad refactoring / isolation risk):**
   - Splitting `src/db/schema.ts` by domain or avoiding eager full-schema evaluation in tests that only touch a few tables (would affect 285+ import sites and Drizzle relational queries).
   - Testing whether Vitest's `pool: "forks"` with shared module caching is safe for `TEST_DATABASE_URL` runs (must first audit module-level mutable state and tests like `qa-seed.test.ts` that mutate `f.migrationOwner` grants).
