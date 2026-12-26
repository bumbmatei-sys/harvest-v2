# Moving `ui-rework` into `main`

A checklist for the release, not an approval. Merging into `main`, every production migration run and the deploy each need the founder's approval.

Written 22 December 2026; measured again on 23 December 2026 on package 2 (pull request #889, measured at `7e2d4270`, merged into `ui-rework` as `f86851d7`: migrations up to `0318`). The migration run was repeated on 26 December after package 12 (`ea62bed5`, up to `0383`, see "Measured again"). What joins after that is not in the numbers below: repeat the marked checks on the final commit.

## First: which migration is the database at?

Check before anything else. `docs/runbooks/database-backups.md` says production is still empty (no tables in `public`). If so, the run applies **everything from `0000`**, and the notes below about locks and existing data matter for staging (`cf-staging`), which has data, and not for an empty production.

Before migrating, create a Neon restore point (`docs/setup/cloudflare-production.md`, step 4; delete it within 30 days, `docs/runbooks/database-backups.md`). The job itself is described in `docs/setup/production-migrations.md`; `cloudflare-production.md` notes that no production migration job exists yet.

## Order

1. Run the database migrations. The production deploy workflow (`.github/workflows/cf-production.yml`) does not run them; they are a separate approved job.
2. Then deploy the code.

`main` ends at migration `0256`. Package 2 adds 46, from `0259` to `0318`. Later packages add more; read them from the end of `drizzle/meta/_journal.json`.

The order is that of `when` in the journal, not of the number: a migration whose `when` is earlier than the last one applied is skipped without an error. **Rule for every package:** just before it merges, its migrations get an `idx` and a `when` above the last entry of `ui-rework`, and never a time in the future. Prove it on a database at the previous `ui-rework` head: after the run, every new migration must have been applied.

### The old code on the new database

Between the two steps the old code runs against the new database. `main`'s own integration tests on package 2's migrations: 280 files, 2,852 tests pass, 34 fail. The migration-owner upgrade files were left out here (they cannot run as root); CI runs them. What the 34 are:

- Volunteers (9, one of them in the collaborator tests): **a real change.** By the decision of 22 December members no longer read the whole roster, sign themselves up or swap. `main`'s screen still offers this: until the new code is live a member, or a collaborator who may only view, sees an incomplete roster and those buttons are refused. Assigning by an owner or admin still works. No data is lost.
- Clean-up jobs (2): the old job does not know the five new rules, so it reports them as late. The jobs are off.
- One extra date in the public event answer, and more details in the Harvest staff's own church list. No private data reaches the public.
- The rest are the tests' own set-up: lists of tables and columns, test owners without a new right, and the demo seed.

Keep the time between the two steps short.

## The way back

- A migration run that fails rolls itself back.
- Bad code: roll the Worker back and keep the schema. The volunteer roster is then limited for members, as described above, and reading plans fail in the old code (`0330`).
- Restore the database only if a migration is at fault (`cloudflare-production.md`). Data written after the restore point is lost.

## Locks

All pending migrations run in **one transaction**, so their locks are held until the last one finishes. A failure rolls all of them back.

Measured on 23 December on a local database at `main`'s state with 50,000 people, 100,000 community memberships, 20,000 ministry members, 1,000,000 audit rows and 2,000 deleted accounts, as an owner without special rights:

- all 46 migrations: 0.6 seconds together (the slowest, `0277`, 0.09 seconds). An empty database, all 294: 2.9 seconds;
- closed for reading and writing until the end: `audit_logs`, `workspaces`, `workspace_members`, `user_profiles`, `contacts`, `companies`, `opportunities`, `crm_pipelines`, `communities`, `community_memberships`, `community_member_invite_referrals`, `community_view_presence`, `campaigns`, `campaign_drafts`, `events`, `event_public_pages`, `event_rsvps`, `volunteers` and the volunteer tables, `ministry_profiles`, `ministry_profile_fields`, `ministry_locations`, `church_directory_entries`, `home_layouts`, `bio_pages`, `blog_settings`, `newsletter_subscribers`, `social_inbox_items`, `social_inbox_notes`;
- closed for writing until the end: 59 more, among them `users`, `accounts` and `sessions` (`0282` puts its deletion guard on them).

### Measured again after package 12

Local databases, a migration owner without special rights:

- empty, `0000` to `0383`: 352 migrations, 4.7 seconds; the slowest, `0113`, 0.18 seconds;
- from `main`'s `0256` with 1,000,000 audit rows, 100,000 people, 99,000 community memberships and 50,000 accounts: 104 migrations, 1.5 seconds; the slowest, `0319`, 0.21 seconds;
- 275 databases filled by `main`'s own tests: 272 went through, and no existing table lost or gained rows except five new clean-up rules. The other three stopped because those tests give a function to another owner (see the checks below);
- 72 tables are closed for reading and writing until the end, now also `files` and `crm_tasks`; 56 more are closed for writing. `event_rsvps` in bulk was not measured.

One column is removed: `0330` drops `personal_reading_plans.done`. The run waits for any long transaction that uses one of these tables, and everyone else then waits behind it: check that none is open first.

Run at a quiet time.

## Checks before the run

- [ ] Every function in `public` belongs to the migration owner. If one does not, the run stops at `0261` or `0293` and rolls back. This must return no row:

  ```sql
  select p.oid::regprocedure, p.proowner::regrole from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proowner <> current_user::regrole
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');
  ```

- [ ] The roles `harvest_app` and `harvest_worker` exist before the run. Six of the new migrations give the worker its rights only when the role is there.
- [ ] Settings added since package 2 are decided for production: the reply-to address, public reports, the totals report, the public file check, the map file and its bucket. `docs/setup/switches.md` has the switches.
- [ ] Staging: the support address in `cloudflare/staging.json` still has the old domain. `map-tiles-upload.yml` can only run from `main`.

- [ ] The production migration owner may run `account_lock_present` (added in `0272`). It takes a row lock on `users`, which needs `UPDATE` on that table. After the run, this must return `true`:

  ```sql
  select has_table_privilege(p.proowner, 'public.users', 'update')
  from pg_proc p where p.oid = 'public.account_lock_present(text)'::regprocedure;
  ```

- [ ] The mailbox behind `SUPPORT_EMAIL` is read. The address is set (`CF08_PRODUCTION_SUPPORT_EMAIL` in `cloudflare/production.json`); the email-change notice (#819) sends people to it.
- [ ] `cloudflare/production.json` still holds placeholders for `CF08_PRODUCTION_HYPERDRIVE_ID` and `CF08_PRODUCTION_EMAIL_FROM`. The step that writes the production config refuses placeholders, so both need real values first.
- [ ] `HARVEST_PEOPLE_FEATURES=all` is for staging only. The step that writes the production settings refuses it (`scripts/cf-prepare-production.ts`); the app itself does not check, so make sure it was not added by hand to the production Worker.
- [ ] No `HARVEST_*` switch was added by hand to the production Worker. The committed production settings hold none (`docs/setup/switches.md`).

## Changes that alter existing data

- `0330` (reading plans) drops `personal_reading_plans.done`, so old app instances fail on reading plans while a deploy runs: do the deploy right after the migration.
- `0294` (invite to serve): duplicate open volunteer records are ended, the oldest stays; pending shift swaps are cancelled. Nothing is deleted.
- `0282` (deletion guard), for accounts that are already deleted only: their pending email-change requests are removed, and (after its review fix) two kinds of community leftovers.

## Open questions for the founder

- [ ] Signed-out visitors on `/` will land on `/welcome`. This needs the founder's OK at the merge into `main`.
- [ ] Settings → Help will say "Yes. The personal account is designed to remain free." (`messages/en.json`, arriving with #720). May we promise that, or should it say only that it is free today?

## Rule for new migrations

A new table with a person's user id needs, from the deletion write guard on (`0282`):

```sql
SELECT public.account_guard_table('public.the_table', 'user_id');
```

and its `DELETE` in `account_delete`.

It also needs forced row security, and a place in "Download my data" or a recorded reason why not (`tests/integration/your-data-coverage.test.ts` checks this).

## What is open in production without a sign-in

Tried on 23 December: a production build with `HARVEST_ENV=production` and no switch set, on synthetic data. Requested without a session: every page and address outside the ministry area (`/workspaces/…` and `/api/workspaces/…`, which the role tests cover: `docs/acceptance/launch-gate-roles.md`).

- Open: the sign-in and welcome pages, the start pages for invitations and shared resources, three newsletter pages whose actions are off, `GET /api/health` (yes or no only), the Bible text, a ministry's profile once that ministry has published it, and files that were made public.
- Everything else that was requested sends the visitor to sign-in, or answers "not found" or "not signed in": Discover, communities, courses, link in bio, giving, forms, the blog, churches, ministers, reading plans.
- Nothing sends, takes a payment or collects answers by itself. Sign-in codes, and the code for changing an account's email address, go out when a person asks for them.

## Cloudflare

`scripts/cf-check-startup.mjs`:

| | Package 2 (`7e2d4270`) | 25 December (`6435e84f`) | Budget |
| --- | --- | --- | --- |
| Upload | not noted | 32.6 MiB | 50 MiB (Cloudflare's limit: 64 MiB) |
| Upload, compressed | 7.1 MiB | 7.6 MiB | none, for information |
| Server module | 24.5 MiB | 26.8 MiB | 30 MiB |
| Start-up | 151 ms | 252 ms (another machine) | 400 ms (Cloudflare's limit: 1 s) |

## Making the repository private

GitHub gives a public repository machines with 4 CPUs and 16 GB; a private one gets 2 CPUs and 8 GB
([runners](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)), and its minutes count against the plan.

- Memory is prepared: every build in Actions, both Worker deploys included, runs with a 4 GB limit and without a second type check (`scripts/next-build.mjs`). It peaked at 6.9 GB here (`docs/performance/2026-12-25-build-memory.md`). The type check runs on its own with a 6 GB limit: in the `typecheck` job, and before the build in both deploys, so a type error still stops a deploy.
- [ ] Not tried on such a machine. Run the whole CI once after the change, before anything depends on it. With half the CPUs the jobs take longer: check their time limits, above all the browser and database jobs.

## Repeat on the final commit

- [ ] The migration run, empty and from `main`'s state, and the list of locks.
- [ ] `main`'s integration tests on the final migrations.
- [ ] Every address without a sign-in in a production build, the ministry area included.
- [ ] The Cloudflare sizes.
- [ ] The migration-owner upgrade tests ran in CI.
