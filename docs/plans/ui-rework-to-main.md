# Moving `ui-rework` into `main`

A checklist for the release, not an approval. Merging into `main`, every production migration run and the deploy each need the founder's approval.

Written 22 December 2026 against `ui-rework` `1974e33`. Read the migration list again before using it: more are on open pull requests.

## Order

1. Run the database migrations. The production deploy workflow (`.github/workflows/cf-production.yml`) does not run them; they are a separate approved job.
2. Then deploy the code.

`main` ends at migration `0256`. Everything from `0259` on is new (0259 to 0276 at the commit above), and more will join before the merge.

Between the two steps the old code runs against the new database. That has not been tested for this release; keep the gap short.

## Locks

All pending migrations run in **one transaction**, so their locks are held until the last one finishes. A failure rolls all of them back.

- Tables locked: `user_profiles`, `workspace_members`, `community_memberships`, `audit_logs`, `home_layouts`, `communities`, `campaign_drafts`.
- Measured during review at 160 ms with 50,000 people and 200,000 memberships (not re-measured for this document). More migrations have joined since.
- `0282` (deletion write guard, pull request #823, not merged at the time of writing) creates triggers on about 55 tables and locks all of them.

Run at a quiet time.

## Checks before the run

- [ ] The production migration owner may run `account_lock_present` (added in `0272`). It takes a row lock on `users`, which needs `UPDATE` on that table. After the run, this must return `true`:

  ```sql
  select has_table_privilege(p.proowner, 'public.users', 'update')
  from pg_proc p where p.oid = 'public.account_lock_present(text)'::regprocedure;
  ```

- [ ] `SUPPORT_EMAIL` is set in production. It comes from `CF08_PRODUCTION_SUPPORT_EMAIL` in `cloudflare/production.json`. Without it the email-change notice (#819) says to contact Harvest support and gives no address.

## Changes that alter existing data

- When invite to serve is in (#801, not merged at the time of writing): duplicate open volunteer records are ended, the oldest stays; pending shift swaps are cancelled. Nothing is deleted.

## Open questions for the founder

- [ ] Signed-out visitors on `/` will land on `/welcome`. This needs the founder's OK at the merge into `main`.
- [ ] Settings → Help will say "Yes. The personal account is designed to remain free." (`messages/en.json`, arriving with #720). May we promise that, or should it say only that it is free today?

## Rule for new migrations

A new table with a person's user id needs, from the deletion write guard on (#823):

```sql
SELECT public.account_guard_table('public.the_table', 'user_id');
```

and its `DELETE` in `account_delete`. If the table's pull request merges after #823, it adds both. If it merges first, #823 adds them.
