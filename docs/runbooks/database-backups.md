# Database backups and restore

Founder approval for this drill: 11 Dec 2026. Production data was never changed.

## What protects the data

- **Provider:** Neon. The project is `harvest-v2` (`cool-wind-15257108`), in region `aws-eu-central-1`, on PostgreSQL 17.
- **Point-in-time restore:** Neon keeps the write history of every branch. A copy can be made at any moment inside the **history retention window**. That window is **6 hours** today (`history_retention_seconds = 21600`). Anything older than 6 hours cannot be restored to an exact moment.
- **Branches today:** `prod` (default), `staging`, `cf-staging`, `dev`, `vercel-preview`, `cf02-test-20261121`.
- **Production is still empty.** No Harvest migration has been applied there yet (no tables in `public`), so the production drill proves the mechanism only. The data drill uses `cf-staging`.

## Before launch (decision needed)

- **Retention window.** 6 hours is short for real data. Raise it to at least 7 days on a paid Neon plan before real data goes in. That is the founder's choice, because it costs money.
- **Restore point before migrations.** Before applying the migrations to production, create a named branch `pre-launch-YYYYMMDD` from `prod`. It stays until the launch is accepted, and at most 30 days. This is the rollback point already planned in the go-live checklist.
- **Off-provider copy (recommended).** Neon branches live in the same account. A nightly logical dump (`pg_dump`) to separate storage, such as Cloudflare R2 in the EU, covers loss of the account itself. This is not built yet.

## Thirty days at most (founder, 22 Dec 2026)

Every backup copy is deleted within 30 days, counted from **the moment its data shows**, not from when the copy was made (a branch made today from a point 7 days back has 23 days left): restore-point branches, `pre-launch-YYYYMMDD`, `prod-before-restore-YYYYMMDD-HHMM`, temporary restore branches and any nightly dump. The deletion record that removes erased people again after a restore ([policy pack §4a](../decisions/hc-02-policy-pack.md)) can only expire if no older copy survives it.

This replaces "stays until the launch is accepted" for `pre-launch-…`: accept the launch within 30 days or take a new restore point. **Nothing enforces this yet.** The founder, or whoever runs a restore, deletes the branches by hand and notes it in the drill log.

## The deletion record (restore_journal)

What a restore would undo is recorded as internal ids in the database (migrations 0305, 0306, 0307). **Nothing below is switched on.**

- **Removal after 30 days** happens in the daily retention job, exported or not. Real data only when that job runs daily.
- **Export** (`npm run restore-journal:export`, every 5 minutes once set up): stores new records encrypted in a bucket of their own, then deletes them from the database. To set up, the founder creates: a bucket that only this job writes to, with a credential that can add objects but not read, change or delete them; a rule deleting each object 30 days after upload; a 32-byte key (64 hex characters) kept outside the database and the bucket. Settings: `RESTORE_JOURNAL_EXPORT_ENABLED=1`, `RESTORE_JOURNAL_KEY`, `RESTORE_JOURNAL_S3_ENDPOINT`, `_BUCKET`, `_REGION`, `_ACCESS_KEY_ID`, `_SECRET_ACCESS_KEY`, `WORKER_DATABASE_URL`.
- A failed export leaves the records in the database and exits with an error (`restore_journal_export_failed`); nothing else watches it yet, so the job's scheduler must report failures.
- **Replay**, on an isolated restored copy with the app, workers, schedules, mail and automatic messages off, with `DATABASE_URL_UNPOOLED` pointing at **the copy** (owner login), `RESTORE_JOURNAL_KEY` and the CRM keys:
  1. Mark it: `npx tsx --import ./scripts/server-only-node.mjs scripts/restore-journal-replay.ts --mark --database <its name> --host <its host> --restore-point <ISO time>`. Without the mark the replay refuses; both steps refuse a wrong name, a host other than the one in `DATABASE_URL_UNPOOLED`, or a database the app or worker is connected to. A restored branch keeps the live database's name, so copy the host from the restored branch itself, never from the variable. Never mark the live database.
  2. Download the exported objects into a folder, then `... scripts/restore-journal-replay.ts --database <its name> --host <its host> --from <folder> --files <list to write>`. It does everything in one transaction, ends every session and prints counts by kind. **The app stays closed until `blocked` is empty**; fix and run again.
     A member removed and added again on the same day is removed again (the safe side): add them back.
  3. Delete the stored files named in the list, import the mail provider's bounce and complaint list (sending stays off without it), and check before opening. If a run is aborted, start again from the same restore point.
- Not yet replayed: records not exported before the old database was lost (up to one export interval), and the invitations-to-serve kinds until 0289 is in.

## Who restores

The founder, or an engineer the founder names. Use a Neon API key scoped to the project, never the account. Every restore goes into a **new branch** first. `prod` is only ever overwritten through Neon's "Restore", which keeps `prod`'s previous state as a backup branch.

## How to restore (to a new branch)

1. Pick the moment: the last good time, inside the retention window, in UTC.
2. Create a branch from `prod` at that moment.
   - Neon console: Branches → Create branch → parent `prod` → "Past data" → time.
   - API:
     `POST /api/v2/projects/{project}/branches` with
     `{"branch":{"name":"restore-YYYYMMDD-HHMM","parent_id":"<prod branch id>","parent_timestamp":"<UTC time>"},"endpoints":[{"type":"read_only"}]}`
3. Verify the branch (see "Checks").
4. Then decide:
   - **Read what you need:** copy single rows back from the branch.
   - **Full rollback, preferred: "Restore" on `prod` from the restored branch** (Neon console, or the restore endpoint on the `prod` branch with the restored branch as source, and `preserve_under_name` set). This overwrites `prod`'s data in place, but Neon first keeps `prod`'s previous state as a backup branch named `prod-before-restore-YYYYMMDD-HHMM`. `prod` keeps its own endpoint, so the app's connection does not change. Check sign-in and one ministry afterwards.
   - **Full rollback, alternative: "Set as default"** on the restored branch. That branch has its own endpoint and connection string, so the app's database connection must be repointed to it. Then check sign-in and one ministry.
5. Delete temporary branches when done.

## Checks after a restore

- Compare the schema with the source branch: Neon API `GET /projects/{project}/branches/{branch}/schema?db_name=harvest`. It must match, except for changes made after the restore time.
- If you have a database connection, run these:
  - `select count(*) from pg_tables where schemaname = 'public';` should equal the source.
  - `select count(*), max(created_at) from drizzle.__drizzle_migrations;` should list the same migrations.
  - Row counts for `workspaces`, `users`, `contacts` and `communities` should equal the source, or be lower by the changes made after the restore time.
- Sign in once on the restored copy before switching traffic to it.
- **Before anything sends again:** re-import the mail provider's bounce and complaint list into the restored copy. If you cannot get that list, **sending stays off** (newsletters, community email, automatic messages) and you tell the founder.

## Drill checks

- **Contents:** `DRILL_SOURCE_URL=... DRILL_RESTORED_URL=... npm run restore-drill:compare` gives rows and a checksum for every table, and each sequence's position, and lists what differs. It reads only, and accepts databases on this machine only; load both copies locally (`pg_dump` and `pg_restore`), with synthetic data. Connect as a role that sees every row, or it fails rather than count a part.
- **Stored files (by hand):** list both buckets (names, sizes, checksums), compare the lists, open one file of each kind.
- **Old copies:** save the branch list from the provider (console or API) to a file and run `npm run restore-drill:branch-ages -- <file>`. It lists every branch other than `prod` and `dev` with the days it has left, and exits with an error when one is past 30 days. It calls nothing and deletes nothing.

## Drill log

| Date (UTC) | Source | Restore time | Result | Time taken |
| --- | --- | --- | --- | --- |
| 2026-12-11 12:33 | `prod` | 11:32:51 (−1 h) | Branch created in about 1 s. Schema dump identical to `prod` (production has no tables yet). Branch deleted. | about 1 s to a ready branch |
| 2026-12-11 12:34 | `cf-staging` | 11:33:27 (−1 h) | Branch created in about 2 s. Schema dump identical to the source: 238 tables. Branch deleted. | about 2 s to a ready branch |

The drill session could not open a direct database connection, because temporary branch hosts are outside its network allowlist. Row-count checks therefore used the schema comparison only. The next drill should run the SQL checks above from a machine that can reach the branch.
| 2026-12-31 18:17 | Local PostgreSQL 16, `main` `defddf18`, made-up data | `pg_dump` / `pg_restore` | All 456 compared tables and sequences identical; 453 tables, 405 migrations, 444 tables with row security, 1602 policies and 782 definer functions on both sides; a row deleted on the copy was reported. Restore-record tests: 26 passed. Not a provider restore: no Neon branch was made, stored files were not compared, and the live databases run PostgreSQL 17. | 5.7 s for dump and restore |
