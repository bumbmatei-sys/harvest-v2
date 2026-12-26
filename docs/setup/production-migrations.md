# Production migrations runbook (0031–0034 and onward)

Status: prepared 11 Nov 2026. **Nothing here is authorized to run.** Applying migrations to staging or production needs Matei's explicit approval for that environment and that run. Applying the schema does not activate any feature: Harvest Connect intake and invitation delivery stay hard-disabled, and the five HC-02 activation decisions (`docs/decisions/hc-02-activation-gates.md`) are separate.

## Staging from 0256 (`cf-staging`)

Tool: `scripts/staging-migrate.ts`, built and tested on a local database only. It has not been run against Neon. A person runs it; approval and the restore branch come first.

**Where it can run.** Only `cf-staging`'s direct endpoint (the host in `docs/setup/qa-preview.md`, branch `br-dry-cell-bau25uuk`), database `harvest`, as `harvest_owner`. Any other host, database or user is refused before connecting, so it cannot reach production. It reaches the database over HTTPS (Neon's `/sql`), for machines that cannot open a database connection.

**How it stays all or nothing.** Every pending migration, the journal rows and the row counts travel as one `DO` statement. One statement either completes or leaves nothing, whatever happens to the connection. Inside it: a 10 second lock wait limit, an advisory lock, and a check that the database still stands where the look saw it. Staging requests that touch a table wait while it runs.

**Steps.** From a checkout of the exact commit to be deployed (`npm ci` first), with `STAGING_OWNER_DATABASE_URL` set in the shell (never in a file in the repository):

1. In Neon, create the restore branch `cf-staging-pre-migrate-<YYYYMMDD>` from `cf-staging`.
2. `npx tsx scripts/staging-migrate.ts`: the look. It changes nothing and stops with a plain sentence when the journal is not at 248 rows / `1797679399379`, the owner does not own every table and function or may not create in the database, `harvest_app` or `harvest_worker` is not as expected, `btree_gist` is unavailable, or the encoding is not UTF8. It prints the collation.
3. `npx tsx scripts/staging-migrate.ts --rehearse`: runs everything on staging and rolls it back, then prints the rows per table before and after. This also shows that the run fits within Neon's limits. Read any line marked `FEWER ROWS`.
4. `npx tsx scripts/staging-migrate.ts --apply`: the same run, kept. It then checks the journal, function owners and forced row security.
5. Deploy the matching app code, then smoke test (step 7 below).

**If something goes wrong.** A database error means nothing was kept. If no answer comes back, run the look: 248 rows means nothing changed; the checkout's full count means it was applied. To go back after a successful run, restore from the branch made in step 1.

**Limits known.** Neon documents 64 MB per HTTP request and response (this run sends about 1.3 MB). It documents no time limit for one HTTP query, so the rehearsal is the test of that. Locally the run takes about 2 seconds; `cf-staging` runs on a 0.25 CU compute and will take longer. If Neon cuts the request off, use a direct connection from another machine instead of retrying.

**Earlier migrations.** 0115 to 0256 were applied to `cf-staging` by the owner one batch at a time before deploys; no tool or job for it was checked in.

## What is pending

| Migration | PR | Change | Notes |
|---|---|---|---|
| `0031_hc06a_contact_sources` | #45 | `contact_source_events` (contact source history) | FORCE RLS; SECURITY DEFINER writers; a writer policy bound to the migrating role |
| `0032_hc06b_association_foundation` | #46 | Verified claim → CRM association tables and functions | Largest (975 lines); many SECURITY DEFINER functions; must follow 0031 |
| `0033_workspace_audience` | #52 | Nullable `workspaces.audience` + check | Additive (column, then check constraint) |
| `0034_user_profiles` | #54 | Owner-only `user_profiles`; backfills existing accounts as onboarding-skipped | Backfill runs before RLS is enabled |

All four are additive (new tables, columns, functions, policies); none drops or rewrites existing data.

**Do not assume production is at 0030.** `docs/setup/neon.md` records that staging and prod had not been migrated or deployed at provisioning. The first step below finds out what is actually applied. The migrator applies every pending migration from the first unapplied one, so prod may receive far more than these four.

## How the migrator behaves

- `npm run db:migrate` runs `scripts/migrate.ts`: Drizzle's migrator over `drizzle/`, using the direct (unpooled) owner connection in `DATABASE_URL_UNPOOLED`.
- Drizzle applies **all pending migrations in one transaction** and records each in `drizzle.__drizzle_migrations`. A failure rolls everything back: no half-applied state.
- "Pending" is decided by comparing each migration's timestamp with the newest recorded `created_at`. Never renumber or re-date merged migrations.
- The script refuses to run outside CI unless given `--dev`, which only accepts the dev endpoint. **There is no production migration job yet**; see "Missing piece" below.
- Run as the migration owner **`harvest_owner`**, never as a Neon admin role: 0031/0032 create SECURITY DEFINER functions owned by the migrating role and a policy granted to the migrating role (`current_user`). The restricted-owner path is what `tests/integration/hc0{3,5,7}-migration-owner-upgrade.test.ts` exercise.

## Missing piece before any run

A small, separately reviewed change is needed to run the migrator against staging/prod: either a manual GitHub Actions job from `main` with its own protected environment holding the staging/prod owner URL (mirroring the `neon` job), or an explicit, documented flag in `scripts/migrate.ts` that checks the target endpoint against `docs/setup/neon-project.json`. Neither exists today. Recommendation: the GitHub Actions job, restricted to `refs/heads/main`, one job per environment, no PR code.

## Procedure (per environment: staging first, then prod)

1. **Approval.** Record Matei's approval for this environment and the exact `main` commit.
2. **Find the applied state** (read-only, owner connection):
   ```sql
   select count(*), max(created_at) from drizzle.__drizzle_migrations;
   ```
   Compare with `drizzle/meta/_journal.json` on that commit (entries count and the last `when`). Write down which migrations will apply. If the schema `drizzle` does not exist, nothing has been applied and the run will create the whole schema.
3. **Restore point.** In Neon, create a branch from the environment branch named `<env>-pre-migrate-<YYYYMMDD>` (instant copy-on-write). This is the rollback.
4. **Check roles.** `harvest_app` exists with no superuser, BYPASSRLS, CREATEROLE, CREATEDB, INHERIT or memberships (0001 refuses otherwise); `harvest_owner` owns the existing public tables.
   From 0044 on, also decide the worker role: create `harvest_worker` first (`docs/setup/worker-role.md`) so 0044 grants the six worker functions. Without it, 0044 still applies (and revokes them from `harvest_app`) but the workers cannot run until the role exists and the grant is run.
5. **Apply** with the approved job (see "Missing piece"), as `harvest_owner`, from the approved `main` commit. Expect `Drizzle migrations applied successfully`.
6. **Verify** (owner connection):
   ```sql
   -- every journal entry is recorded
   select count(*) from drizzle.__drizzle_migrations;
   -- new tables have RLS on and forced
   select relname, relrowsecurity, relforcerowsecurity from pg_class
    where relname in ('contact_source_events','connect_response_subjects','connect_consent_origins','connect_claim_completions','user_profiles');
   -- runtime role: user_profiles has no delete
   -- (a comma list in has_table_privilege is "any of", so check each privilege separately)
   select has_table_privilege('harvest_app','public.user_profiles','select') as can_select,
          has_table_privilege('harvest_app','public.user_profiles','insert') as can_insert,
          has_table_privilege('harvest_app','public.user_profiles','update') as can_update,
          has_table_privilege('harvest_app','public.user_profiles','delete') as can_delete;   -- expect true, true, true, false
   -- 0033 column and check
   select column_name, is_nullable from information_schema.columns where table_name='workspaces' and column_name='audience';
   -- 0034 backfill: every pre-existing account has a skipped row
   select (select count(*) from users) as users, (select count(*) from user_profiles where onboarding_skipped_at is not null) as skipped;
   -- 0114 statement limits for the runtime logins in this database (0114 only raises a notice if it could not set them)
   select r.rolname, s.setconfig from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
    join pg_database d on d.oid = s.setdatabase
    where d.datname = current_database() and r.rolname in ('harvest_app', 'harvest_worker');
   ```
   Expect RLS true/true on every listed table, select/insert/update `true` and `can_delete = false`, `audience` nullable, and `skipped = users` immediately after the run. For 0114 expect `harvest_app {statement_timeout=20s}` and `harvest_worker {statement_timeout=60s}`; if a row is missing, run the 0114 block again as the owner that created the logins before releasing.
7. **Smoke test** the deployed app on that environment: sign in, open a ministry, open `/account/welcome` with an existing account (no onboarding redirect), CRM People list loads. No real messages, no intake.
8. **Record** the result (commit, migrations applied, verification output, restore-branch name) in the PR or acceptance record, then delete the restore branch only after Matei agrees.

## Rollback

There are no down migrations. If step 5 fails, the transaction rolled back and the database is unchanged: fix forward in a new PR. If a problem appears after a successful run, prefer a forward-fix migration; restoring the `<env>-pre-migrate-*` branch loses every write made after the migration, so it is a last resort that needs Matei's decision.

## Order

**Migrate before deploying the matching app code.** All four migrations are additive, so the currently running app keeps working on the new schema; the reverse is not true (for example, code from #54 reads `user_profiles`, so `/account/welcome` fails if it is deployed before 0034).


Staging, smoke test, then prod. Never prod first, never skip a migration, never apply 0034 without 0031–0033 (the migrator enforces order).
