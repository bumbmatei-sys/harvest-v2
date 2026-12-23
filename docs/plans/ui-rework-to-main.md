# Moving `ui-rework` into `main`

A checklist for the release, not an approval. Merging into `main`, every production migration run and the deploy each need the founder's approval.

Written 22 December 2026 against `ui-rework` `1974e33`. Read the migration list again before using it: more are on open pull requests.

## First: which migration is the database at?

Check before anything else. `docs/runbooks/database-backups.md` says production is still empty (no tables in `public`). If so, the run applies **everything from `0000`**, and the notes below about locks and existing data matter for staging (`cf-staging`), which has data, and not for an empty production.

Before migrating, create a Neon restore point (`docs/setup/cloudflare-production.md`, step 4; delete it within 30 days, `docs/runbooks/database-backups.md`). The job itself is described in `docs/setup/production-migrations.md`; `cloudflare-production.md` notes that no production migration job exists yet.

## Order

1. Run the database migrations. The production deploy workflow (`.github/workflows/cf-production.yml`) does not run them; they are a separate approved job.
2. Then deploy the code.

`main` ends at migration `0256`. Everything from `0259` on is new (0259 to 0276 at the commit above), and more will join before the merge.

Between the two steps the old code runs against the new database. Reported by the senior review (not re-run for this document): `main`'s integration suite on the `ui-rework` migrations `0259` to `0273` ran 259 of 284 files, about 2,850 tests, with 11 failures, none in application behaviour (inventory lists, and one test owner without the right `account_lock_present` needs). 25 owner-upgrade files timed out, so they are unproven, and later migrations are not covered. Keep the gap short.

## The way back

- A migration run that fails rolls itself back.
- Bad code: roll the Worker back and keep the schema.
- Restore the database only if a migration is at fault (`cloudflare-production.md`). Data written after the restore point is lost.

## Locks

All pending migrations run in **one transaction**, so their locks are held until the last one finishes. A failure rolls all of them back.

- Tables locked: `user_profiles`, `workspace_members`, `community_memberships`, `audit_logs`, `home_layouts`, `communities`, `campaign_drafts`.
- Measured during review at 160 ms with 50,000 people and 200,000 memberships, on migrations `0259` to `0273` only (not re-measured for this document). Later migrations are not in that number.
- `0282` (deletion write guard, pull request #823, not merged at the time of writing) creates triggers on about 55 tables and locks all of them.
- The People features migration (pull request #834, not merged) locks `workspaces`, `companies` and `opportunities` until the run ends.

Run at a quiet time.

## Checks before the run

- [ ] The production migration owner may run `account_lock_present` (added in `0272`). It takes a row lock on `users`, which needs `UPDATE` on that table. After the run, this must return `true`:

  ```sql
  select has_table_privilege(p.proowner, 'public.users', 'update')
  from pg_proc p where p.oid = 'public.account_lock_present(text)'::regprocedure;
  ```

- [ ] The mailbox behind `SUPPORT_EMAIL` is read. The address is set (`CF08_PRODUCTION_SUPPORT_EMAIL` in `cloudflare/production.json`); the email-change notice (#819) sends people to it.
- [ ] `cloudflare/production.json` still holds placeholders for `CF08_PRODUCTION_HYPERDRIVE_ID` and `CF08_PRODUCTION_EMAIL_FROM`. The step that writes the production config refuses placeholders, so both need real values first.
- [ ] `HARVEST_PEOPLE_FEATURES=all` (#834) is for staging only, never production.

## Changes that alter existing data

- `0330` (reading plans) drops `personal_reading_plans.done`, so old app instances fail on reading plans while a deploy runs: do the deploy right after the migration.
- When invite to serve is in (#801, not merged at the time of writing): duplicate open volunteer records are ended, the oldest stays; pending shift swaps are cancelled. Nothing is deleted.
- When #823 is in, for accounts that are already deleted only: their pending email-change requests are removed, and (after its review fix) two kinds of community leftovers.

## Open questions for the founder

- [ ] Signed-out visitors on `/` will land on `/welcome`. This needs the founder's OK at the merge into `main`.
- [ ] Settings → Help will say "Yes. The personal account is designed to remain free." (`messages/en.json`, arriving with #720). May we promise that, or should it say only that it is free today?

## Rule for new migrations

A new table with a person's user id needs, from the deletion write guard on (#823):

```sql
SELECT public.account_guard_table('public.the_table', 'user_id');
```

and its `DELETE` in `account_delete`. If the table's pull request merges after #823, it adds both. If it merges first, #823 adds them.
