# U02-07: old campaign tasks, milestones and expenses

Plan only, read from `ui-rework` at `d7200156` and a fresh local database on 24 Dec 2026. Nothing is moved or dropped by this document.

## Where things stand

The move itself has already happened:

- `0248_campaign_shared_tasks` copied campaign boards to `task_projects`, and milestones and tasks to `crm_tasks`, keeping their ids.
- `0249_campaign_spend_ledger` copied campaign expenses to `ministry_expenses`, keeping their ids.

The four old tables (`campaign_boards`, `campaign_tasks`, `campaign_milestones`, `campaign_expenses`) are leftovers.

## What still touches the old tables

| What | Finding |
| --- | --- |
| App code | Nothing reads or writes them. Home and the calendar read `crm_tasks`. |
| Database functions, views, triggers | None name them. |
| Foreign keys into them | Only among themselves. |
| App role rights | `SELECT` only. |
| `src/db/schema.ts` | Still declares all four. |
| `tests/integration/your-data-coverage.test.ts` | Lists their person columns. |
| Older tests | `cw-boards`, `cw-budget`, `ministry-ledger`, `campaign-shared-tasks` and the coverage test name them, several to prove the move. |

`campaign_budget_lines` (planned amounts) is not part of this: it was never a copy of anything and stays.

## One fault to fix first

`0248` stored each old due date as midnight UTC. The app now stores a day as the last minute of that day in the ministry's time zone, and reads a day back in that zone. So every moved open task and milestone is wrong in one of two ways:

- West of UTC it shows **one day early**.
- In UTC and east of it the day is right, but it counts as **overdue for the whole due day**, because overdue means "due before now" (`src/lib/crm-tasks.ts`, `src/server/campaign-boards.ts`).

- Only rows that existed before `0248` ran are affected. No migration has been applied to production, so production has none. Staging may.
- Fix: one migration that rewrites `due_at` only where the row's id is in `campaign_tasks` or `campaign_milestones` **and** `due_at` still equals the old `due_date` at 00:00 UTC (so nothing a person has changed since is touched). The new value is the last minute of `due_date` in the ministry's zone. A ministry whose zone name the database does not know is left as it is and listed.
- Test: ministries west of UTC, in UTC and east of it; a moved open row shows its own day and is not overdue during that day, in each; an edited row does not change; a second run changes nothing.
- This has to run while the old tables still exist.

## Moving without loss: the check before anything is dropped

Read-only queries, run on staging by someone with that access (not from a session):

1. For each old table, the count of old rows whose id is missing from its new table. Expected 0.
2. For expenses: the sum of amounts per ministry, campaign and currency, old against new rows with the same ids. Expected equal for rows not edited since.
3. For tasks: title, status and assignee of rows with `updated_at` older than the move. Expected equal.

Not carried over: an expense's `updated_at` (the shared table has none). Nothing shows it today.

A row missing from the new table is a stop: find out why before going on. Rows changed or archived since the move are expected to differ.

## Dropping the old tables (later, its own change)

1. Merge the date fix and confirm the checks on staging.
2. In one change: a migration that drops `campaign_tasks`, `campaign_milestones`, `campaign_boards`, `campaign_expenses` (in that order), the four declarations in `schema.ts`, their lines in the coverage test, and the tests that only exercised the old tables. Tests that prove the upgrade itself keep running against the migration history.
3. Migration numbers come from the coordinator.

## How to go back

- Before the drop: take a data-only dump of the four tables. It holds names and notes that later deletions never reach, so it gets an end date: **delete it 30 days after the drop**, and record that it was deleted.
- The app does not read them, so going back to the previous app build needs nothing.
- If the tables are wanted again: recreate them with a new migration (never edit an old one) and load the dump. Ids are unchanged, so the rows line up with the shared ones.
- Going back does **not** move later work from the shared tables into the old ones, and should not.

## Decided

Fix the dates first. Drop the old tables only after the first production release, so that release has one less destructive step.
