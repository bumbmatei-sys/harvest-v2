# Wave 3 Production Readiness Checklist

Status: **Pre-launch checklist only.** Do not deploy to production, run live migrations, or provision paid resources without explicit founder approval for each step.

See also: [cloudflare-production.md](../setup/cloudflare-production.md), [production-migrations.md](../setup/production-migrations.md), [database-backups.md](../runbooks/database-backups.md).

---

## 1. Deployment & Rollback Checklist

1. **Build & verify exact `main` commit:**
   - Confirm the approved 40-character `main` commit SHA (`expected_sha`) has green CI.
   - `npm run typecheck` and `scripts/cf-build.sh` pass in the secret-free `build` job of `.github/workflows/cf-production.yml`.
   - Confirm `scripts/cf-prepare-production.ts` and `tests/cf07/prepare-staging.ts` emit:
     `observability: { enabled: true, logs: { enabled: true, invocation_logs: false } }`.
2. **Create Neon restore point branch before migrations:**
   - Branch `prod` (`br-twilight-dust-bak1tfvb`) to `prod-pre-cutover-<YYYYMMDD>` in Neon before touching the database.
3. **Apply migrations `0428–0434` as `harvest_owner`:**
   - Run through the approved migration path as `harvest_owner` (never as `harvest_app` and never inside the Worker deploy job).
   - Note: `drizzle/0428` through `drizzle/0434` (including `drizzle/0433_auto_dm_opt_out.sql` and `drizzle/0434_managed_ads_inflight_quota.sql`) are now merged in `main` (`538b282e`).
   - Re-verify the applied migration count and latest timestamp after running (see Section 2).
4. **Deploy Worker:**
   - Dispatch `.github/workflows/cf-production.yml` with:
     - `action=deploy`
     - `expected_sha=<approved 40-char main SHA>`
     - `smoke=false` on the initial deploy before attaching the custom domain, then `smoke=true` once the custom domain points at `harvest-production`.
5. **Smoke checks (automated in `cf-production.yml` + manual spot check):**
   - `GET /sign-in` → HTTP `200` with `cache-control: private, no-store`
   - `GET /manifest.webmanifest` → HTTP `200`
   - `GET /api/health` → HTTP `200` with JSON `{"ok": true}` (DB-backed check)
   - Manual check: sign in with founder account, load ministries page and one module page (light/dark, mobile width), check `Worker Startup Time` and error rates for 30 minutes.
6. **Instant rollback command:**
   - Via GitHub Actions: dispatch `.github/workflows/cf-production.yml` with `action=rollback` and the same `expected_sha`.
   - Direct Wrangler equivalent (only when approved):
     ```bash
     cloudflare/tooling/node_modules/.bin/wrangler rollback --name harvest-production --message "rollback from <SHA>" --yes
     ```
   - Database rollback (only if a migration is at fault): restore from `prod-pre-cutover-<YYYYMMDD>` per [production-migrations.md](../setup/production-migrations.md). Data written after the restore point is lost; require explicit founder sign-off first.

---

## 2. Staging Migration Status Check

Run against the **staging** database before launch cut-over:

```sql
SELECT count(*), max(created_at) FROM drizzle.__drizzle_migrations;
```

- **Explicit gate:** Migrations `0428–0434` **must be verified/applied on staging before launch**. Do not apply migrations to production until staging matches the target count and smoke tests pass on staging.

---

## 3. Backup & Restore Drill Checklist

- [ ] **30-day Neon branch retention check:** Run `npm run restore-drill:branch-ages -- branches.json` and confirm no backup branches remain past 30 days without explicit review. Note: `agedBranches()` in `scripts/restore-drill.ts` defaults to `live = ["prod", "dev"]`; if `staging` is a persistent Neon branch, pass `["prod", "dev", "staging"]` as the `live` argument (or exclude `staging` from `branches.json` before running) so it is not falsely flagged `PAST DUE` after 30 days.
- [ ] **Scheduled `restore-journal:export`:** Confirm the founder-provisioned write-only S3/R2 bucket, 30-day object lifecycle rule, 32-byte `RESTORE_JOURNAL_KEY`, and 5-minute schedule are configured for `npm run restore-journal:export` (`RESTORE_JOURNAL_EXPORT_ENABLED=1`) per [database-backups.md](../runbooks/database-backups.md).
- [ ] **Restore drill & SQL row-count verification:**
  - Restore a throwaway Neon branch from a recent restore point.
  - Mark the restored branch with `scripts/restore-journal-replay.ts --mark --database <name> --host <restored-host> --restore-point <ISO time>` and replay exported journal batches.
  - Confirm `blocked` is empty.
  - Dump the source snapshot and restored Neon branch into local PostgreSQL databases on `127.0.0.1` / `localhost` (`pg_dump` / `pg_restore` against read-only snapshots), then run `DRILL_SOURCE_URL=postgresql://...127.0.0.1/... DRILL_RESTORED_URL=postgresql://...127.0.0.1/... npm run restore-drill:compare`. `scripts/restore-drill-compare.ts` enforces `LOCAL_ONLY` (`127.0.0.1` or `localhost`, without a `host` query param) and will reject remote Neon URLs directly. Verify table row counts and checksums match expected values.
  - Delete the throwaway branch after recording results.

---

## 4. Missing Founder External Resources

All items below must be provisioned/configured by the founder outside this repository before cut-over:

- **Neon `prod` compute:** Branch `br-twilight-dust-bak1tfvb` sized to at least 1 CU (autoscale up to 2 CU, scale-to-zero off or cold start accepted). Roles: `harvest_owner`, `harvest_app` (and `harvest_worker` when jobs are enabled).
- **Hyperdrive:** `harvest-production-app` pointing at the `prod` endpoint with `harvest_app` and **caching disabled**. Record its ID in `cloudflare/production.json` and `cloudflare/staging.json`.
- **R2 bucket:** `harvest-production-files` (private, no public access, no `r2.dev` URL, location hint Europe).
- **Worker secrets** (on `harvest-production`, unique production values, never copied from staging):
  - `BETTER_AUTH_SECRET` (32+ chars, distinct from `FILE_GRANT_SECRET`)
  - `FILE_GRANT_SECRET` (32+ chars, distinct from `BETTER_AUTH_SECRET`)
  - `RESEND_API_KEY` (production sending key for verified domain)
- **GitHub environment:** `cloudflare-production` with required reviewers, deployment branch restricted to `main`, and secrets `CLOUDFLARE_API_TOKEN` (production-only, Workers Scripts Edit) and `CLOUDFLARE_ACCOUNT_ID`.
- **Optional:** `CF07_STAGING_MAP_FILE` (and matching `CF07_STAGING_MAP_BUCKET`) if enabling street map tiles on staging.
- **Cloudflare DPA / alert clicks:** Execute Cloudflare Data Processing Addendum / sub-processor review and enable dashboard/alerting notifications (5xx, startup errors, Neon connection spikes).

---

## 5. Background Jobs & Cron Triggers

- **Background jobs and cron triggers remain DISABLED** until separately approved by the founder. Moving hosting to Cloudflare Workers does not enable CF-04 queues, cron schedules, `restore-journal:export` scheduling, or automated outbound delivery.
