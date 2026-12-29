# Staging Migrations (`0428–0434`) & Backup Restoration Drill Runbook

> **Authorization rule:** **No live or production migration is authorized without explicit founder sign-off** for that specific environment and commit. Applying schema changes never enables gated features, background queues, cron triggers, live payments, or outbound sending.

Cross-references:
- [Database backups and restore](database-backups.md) (Neon branches, 30-day retention cap, `restore_journal` export/replay, drill log)
- [Production migrations runbook](../setup/production-migrations.md) (earlier `0031–0034` & `0256` staging details)
- [Wave 4 beta readiness checklist](../checklists/wave4-beta-readiness.md)

---

## 1. Migrations in Scope (`0428–0434`)

Verify exact filenames and timestamps against `drizzle/meta/_journal.json` on the approved commit before running:

| Tag | `when` (journal) | Purpose |
| --- | --- | --- |
| `0428_blog_posts_body_blocks` | `1798443383336` | Blog posts `body_blocks` column |
| `0429_event_rsvp_checkin_idempotency` | `1798473058832` | Event RSVP & QR check-in idempotency |
| `0430_volunteer_double_booked_service_gone` | `1798490829598` | Volunteer `double_booked` ignores archived services |
| `0431_shared_connection_and_usage_meters` | `1798490830000` | Shared external connection pool & `autoDmRuns` / `managedAds` meters |
| `0432_campaign_budget_totals_currency` | `1798490830001` | Campaign budget totals currency resolution |
| `0433_auto_dm_opt_out` | `1798490831000` | HMAC-hashed STOP opt-out storage & race-free check |
| `0434_managed_ads_inflight_quota` | `1798490832000` | `managedAds` in-flight quota guard & RLS policy on `ads_launch_requests` |

> **Important tool note:** `scripts/staging-migrate.ts` currently pins `stagingTarget` in `scripts/lib/staging-migrate.ts` to branch `br-dry-cell-bau25uuk` (`cf-staging`) at **248 recorded rows / `1797679399379`** (migration `0256`). If `cf-staging` is already past `0256`, `scripts/staging-migrate.ts` will stop before making any change and report the actual journal count/timestamp. Do **not** weaken or bypass that guard in place without a reviewed PR.

---

## 2. Pre-Checks (Read-Only)

Run from a clean checkout of the exact commit to deploy (`npm ci` complete). Keep secrets in shell env vars only — never commit connection strings or paste them into issues/logs.

1. **Confirm founder approval** for the target staging environment and exact commit SHA.
2. **Confirm branch age hygiene** (every non-live Neon branch must be deleted within 30 days of the data timestamp it shows; see [database-backups.md](database-backups.md#thirty-days-at-most-founder-22-dec-2026)):
   - Save the Neon branch list JSON to a local file, then run:
     ```bash
     npm run restore-drill:branch-ages -- <branches.json>
     ```
   - Exits non-zero if any copy is past 30 days. Delete expired copies before adding more.
3. **Inspect current staging database state** (read-only owner query):
   ```sql
   SELECT current_database() AS database,
          current_user AS who,
          current_setting('neon.branch_id', true) AS branch,
          current_setting('server_encoding') AS encoding;

   SELECT count(*)::int AS applied_rows,
          max(created_at)::text AS newest_when
   FROM drizzle.__drizzle_migrations;
   ```
   Compare `applied_rows` and `newest_when` against `drizzle/meta/_journal.json`. Confirm:
   - You are connected to `cf-staging` (`br-dry-cell-bau25uuk`), database `harvest`, as **`harvest_owner`** (never as a Neon admin role).
   - `harvest_app` has no `SUPERUSER` or `BYPASSRLS`.
   - `harvest_worker` exists.
4. **If staging is still at 248 rows / `1797679399379`**, run the built-in read-only look:
   ```bash
   STAGING_OWNER_DATABASE_URL="<direct-owner-url>" npx tsx scripts/staging-migrate.ts
   ```
   Expect: `Everything the run needs is in place. Nothing was changed.`

---

## 3. Create Neon Restore Point Before Migrating

Create an instant copy-on-write branch from `cf-staging` **before** applying any migration:

- **Name:** `cf-staging-pre-migrate-YYYYMMDD` (UTC date)
- **Neon console:** Branches → Create branch → parent `cf-staging` → Current state → name `cf-staging-pre-migrate-YYYYMMDD`.
- **Or Neon API** (project-scoped API key, never account-wide):
  ```http
  POST /api/v2/projects/{project}/branches
  {"branch":{"name":"cf-staging-pre-migrate-YYYYMMDD","parent_id":"br-dry-cell-bau25uuk"},"endpoints":[{"type":"read_only"}]}
  ```
- Record the branch ID, creation timestamp (UTC), and 30-day deletion deadline in the acceptance/drill log.

---

## 4. Dry-Run / Replay Verification (`0428–0434`)

Never apply directly without rehearsing first:

- **Path A — Using `scripts/staging-migrate.ts` (when staging is at its pinned baseline):**
  ```bash
  STAGING_OWNER_DATABASE_URL="<direct-owner-url>" npx tsx scripts/staging-migrate.ts --rehearse
  ```
  Runs every pending migration in a single `DO` block with `lock_timeout = 10s`, an advisory lock, row counts before/after, and **rolls everything back**. Inspect any line marked `FEWER ROWS` before proceeding.

- **Path B — Isolated throwaway Neon branch (when staging is already past `0256`, or for isolated `0428–0434` testing):**
  1. Create a temporary branch `cf-staging-rehearse-0428-0434-YYYYMMDD` from `cf-staging`.
  2. Apply pending migrations **only to that throwaway branch** using the approved unpooled owner connection string pointing to the throwaway branch host:
     - Either `CI=true DATABASE_URL_UNPOOLED="<throwaway-direct-owner-url>" npm run db:migrate` (Drizzle applies all pending migrations in one transaction and records them in `drizzle.__drizzle_migrations` via `scripts/migrate.ts`), **or**
     - Execute `0428` through `0434` in exact journal order inside a single transaction (`BEGIN; ... COMMIT;`) if replaying only that window onto a snapshot already at `0427`.
  3. Run the post-migration checks in Section 5 against the throwaway branch.
  4. Delete the throwaway branch once results are recorded.

---

## 5. Applying to Staging & Post-Migration Checks

Only after the dry-run passes and the restore branch exists:

1. **Apply:**
   - **Path A (pinned baseline):**
     ```bash
     STAGING_OWNER_DATABASE_URL="<direct-owner-url>" npx tsx scripts/staging-migrate.ts --apply
     ```
     Built-in verification confirms journal length, function owners (`harvest_owner`), and forced RLS on ministry tables.
   - **Path B (staging past `0256`):** Run `CI=true DATABASE_URL_UNPOOLED="<cf-staging-direct-owner-url>" npm run db:migrate` from the approved commit as `harvest_owner`.
     *(Reminder: `scripts/migrate.ts` refuses to run without `CI=true` unless given `--dev`, which only accepts the dev endpoint in `docs/setup/neon-project.json`.)*

2. **Verify journal & schema** (read-only owner connection):
   ```sql
   -- Journal matches checkout exactly
   SELECT count(*)::int AS applied_rows, max(created_at)::text AS newest_when
   FROM drizzle.__drizzle_migrations;

   -- Key 0433 / 0434 objects & RLS status
   SELECT relname, relrowsecurity, relforcerowsecurity
   FROM pg_class
   WHERE relname IN ('ads_launch_requests')
      OR relname LIKE '%auto_dm%';

   -- Verify 0434 policy exists on ads_launch_requests
   SELECT policyname, cmd, roles
   FROM pg_policies
   WHERE tablename = 'ads_launch_requests'
     AND policyname = 'ministry_plan_count_read';
   ```

3. **Row-count sanity check:**
   Compare table counts before and after (for Path A, printed directly by `scripts/staging-migrate.ts`). Verify no existing table unexpectedly dropped rows:
   ```sql
   SELECT 'workspaces' AS tbl, count(*) FROM public.workspaces
   UNION ALL SELECT 'users', count(*) FROM public.users
   UNION ALL SELECT 'contacts', count(*) FROM public.contacts
   UNION ALL SELECT 'communities', count(*) FROM public.communities
   UNION ALL SELECT 'ads_campaigns', count(*) FROM public.ads_campaigns
   UNION ALL SELECT 'ads_launch_requests', count(*) FROM public.ads_launch_requests;
   ```
   *(Because forced RLS applies to `harvest_owner`, run row-count checks with `SET row_security = off;` inside a read-only transaction if checking as owner, matching `scripts/restore-drill.ts`.)*

4. **Smoke test deployed staging app** (synthetic test accounts only):
   - `GET /api/health` returns healthy.
   - Sign in, open a ministry, confirm Home loads on phone and desktop.
   - Verify Events RSVP/check-in, Volunteers, Services, and Finance/Budget screens load without errors.
   - Confirm gated features (live payments, outbound email/SMS, Auto-DM, public file uploads) remain OFF.

---

## 6. Isolated Backup Restoration Drill Procedure

Follow [database-backups.md](database-backups.md) for full details and retention rules. To prove restore integrity **without touching staging or production**:

1. **Create an isolated restore branch** from `cf-staging` at a UTC timestamp inside Neon's history retention window (currently 6 hours — raise to ≥7 days before real beta data per [database-backups.md](database-backups.md)):
   ```http
   POST /api/v2/projects/{project}/branches
   {"branch":{"name":"restore-drill-YYYYMMDD-HHMM","parent_id":"br-dry-cell-bau25uuk","parent_timestamp":"<UTC ISO time>"},"endpoints":[{"type":"read_only"}]}
   ```
2. **Compare schemas via Neon API:**
   `GET /projects/{project}/branches/{branch}/schema?db_name=harvest` — must match the source branch except for changes after `parent_timestamp`.
3. **Compare full contents locally (read-only):**
   Dump source and restored copies locally with `pg_dump` / `pg_restore` (synthetic data only), then run:
   ```bash
   DRILL_SOURCE_URL="postgres://127.0.0.1:.../source" \
   DRILL_RESTORED_URL="postgres://127.0.0.1:.../restored" \
   npm run restore-drill:compare
   ```
   `scripts/restore-drill-compare.ts` enforces local-only URLs (`127.0.0.1` / `localhost`), runs inside `repeatable read read only`, compares row counts and order-independent checksums across `public` and `drizzle` tables plus sequence positions, and exits `0` only when `differ` is empty.
4. **If replaying `restore_journal` (when enabled for real data):**
   Keep app, workers, schedules, mail, and automatic messages **OFF**. Point `DATABASE_URL_UNPOOLED` at the isolated restored copy only, then follow the exact two-step `--mark` and replay sequence in [database-backups.md](database-backups.md#the-deletion-record-restore_journal):
   - `npx tsx --import ./scripts/server-only-node.mjs scripts/restore-journal-replay.ts --mark --database <name> --host <restored host> --restore-point <ISO time>`
   - `npx tsx --import ./scripts/server-only-node.mjs scripts/restore-journal-replay.ts --database <name> --host <restored host> --from <folder> --files <list>`
   The app stays closed until `blocked` is empty.
5. **Stored files check (by hand):**
   List source and backup R2 buckets (names, sizes, checksums), compare, and open one file of each kind.
6. **Clean up & log:**
   Delete the temporary restore branch after the drill, and append a row (Date UTC, Source, Restore time, Result, Time taken) to the Drill log in [database-backups.md](database-backups.md#drill-log).

---

## 7. Rollback Rules

- **There are no down migrations.**
- **If a migration fails mid-run:** It ran in a single transaction, so the database is unchanged. Investigate and fix forward in a new PR.
- **If a failure produces no response (timeout / dropped HTTPS response):** Do **not** retry blindly. Re-run the read-only journal query first to confirm whether `applied_rows` is unchanged or already at the new count.
- **If a defect appears after a successful migration:** Prefer a **forward-fix migration**.
- **Branch restore is a last resort:** Restoring `cf-staging-pre-migrate-YYYYMMDD` (or `pre-launch-YYYYMMDD` in production) discards every write made after that restore point and **requires explicit founder approval**. Never overwrite `prod` directly without Neon's `preserve_under_name` backup branch (see [database-backups.md](database-backups.md#how-to-restore-to-a-new-branch)).
- **Production reminder:** No production migration (`br-twilight-dust-bak1tfvb`) or production restore is authorized until explicit founder sign-off.
