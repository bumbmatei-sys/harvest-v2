# U10-10: delete a ministry

Plan only, for review before anything is built. Read from `ui-rework` at `d7200156` on 24 Dec 2026.

Decided (13 Dec, `docs/decisions/2026-12-13-founder-decisions.md`): the plan is cancelled at once; data is kept 30 days, then erased. An owner deleting their account must first transfer or delete the ministry.

## Who and how

- Owner only. Settings > Ministry > Data and danger zone.
- A sign-in no older than the one account deletion asks for, then type the ministry's name.
- The screen says in short lines: what goes offline now, the date of erasing, what is kept and why, and how to undo.
- Offer "Export ministry data" first. Export is its own task; until it exists the screen does not claim it.
- Every other owner and admin gets a notice. The act is audited.

## Day 0: what stops at once

One place answers "is this ministry open?" (`workspaces` gets the closing day; one database function reads it). Every public read, job and join path asks it, so nothing needs its own switch.

| Stops | Detail |
| --- | --- |
| Public ministry page, link in bio, blog, give page, church directory entry | "not available", the same answer as an address that never existed |
| Course, product, creator and author pages; new enrolments | closed, also in Discover |
| Communities | pages, joining, chat and live |
| Event pages, registration and tickets | closed. People with a future registration get one in-app notice on day 0, "This event was cancelled", and no email |
| Calendar feeds, and the ministry's events and shifts in personal calendars | emptied or removed |
| Church referrals, inquiries, map and nearby results, followed feeds | the ministry no longer appears or receives |
| Shared document links; public files and pictures | no longer served |
| Public addresses and handles | held, so nobody else can take them |
| Forms, QR links, Connect intake, "Message me", newsletter signup and confirm | refuse new entries |
| Scheduled social posts, newsletters, automations, community email, reminders, automatic steps | cancelled or skipped; **nothing sends after day 0**, and jobs already queued check again before sending |
| Auto-DMs, inbox replies, external blog publishing | stopped. Posts already on other sites stay there, and the confirmation screen says so |
| Running ads, ad and analytics sync | **pause each ad at the provider first**: revoking a connection does not stop the spending. If a pause fails, the owner is told which ad and where to stop it |
| Outgoing webhooks | stopped |
| Recurring gifts and the payment connection | stopped at the provider before the connection is removed |
| Invitations (staff, members, volunteers, serving) and a pending ownership transfer | cannot be accepted |
| Connected accounts (ads, social, mail, calendar, files) | revoked at the provider after the pauses above, fail closed, as account deletion does |
| Plan | cancelled. There is no payment provider yet, so today this only records it |

### What keeps working

- Unsubscribe from the newsletter and from community email, including the links in mail already sent.
- Privacy requests (`/api/public/connect/rights`).
- The courses and downloads a person already has, until day 30.

### Workspace APIs

The ministry's own APIs (everything behind `withTenant`) refuse staff too from day 0. The only exceptions are undo, export and the closing screen.

## The 30 days

- Staff and members can sign in and see one screen: the ministry is closing on a date. Only the owner can undo.
- Members and learners keep their own accounts, their Bible, notes, prayers and reading plans, which are not the ministry's.
- They keep the courses and downloads from this ministry that they already have until day 30. Its community and everything else close on day 0.
- **Undo** (owner, fresh sign-in; no typed name, undoing is easy, founder 25 Dec): the ministry reopens. Connected accounts must be linked again, cancelled sends stay cancelled, and pages come back as they were.

## Day 30: erasing

A job, **off in production** until the founder approves it, behind its own hard-off constant like the other clean-ups.

- Today 342 tables carry `tenant_id` and 111 foreign keys point at `workspaces` (31 cascade). Deleting the workspace row is therefore not an erase. The job goes table by table, in batches, safe to run again after a stop.
- **A coverage test** lists every table with ministry data as *erase*, *keep* (with the reason) or *scrub*, and fails when a new table is not listed. Tables without `tenant_id` that hold ministry data are listed by hand in the same test.
- Files in storage: every object under the ministry's records is removed, including pictures on public pages. Rows are removed only after their objects, or the object keys are kept in a removal list until the store confirms.
- The workspace row stays as a tombstone: id, closing and erasing days, no name. Kept records still point at something.
- People are not deleted: their memberships are. Their accounts stay theirs.

## What is kept

| Kept | Why | For how long |
| --- | --- | --- |
| Gift, payment and consent audit records | Founder, 28 Nov | 10 years, then the existing retention rule |
| The gift ledger and receipts | Bookkeeping and tax law of the ministry's country | 10 years; a legal check before launch |
| Suppression lists (email and newsletter blocks) | So a person who said stop is never mailed again | Kept after erasing, as coded values only, with no name |
| Other audit rows | Existing rule | 12 months |

Kept rows are cut down to what the reason needs; contact details that are not part of a required record are removed.

## Sole owner and account deletion

Already true: account deletion is refused while the person is a ministry's only owner, and offers transfer. This adds the second way out: delete the ministry. **A closing ministry no longer blocks** its owner's account deletion. When there is no other owner, undo is then gone, and the account screen says so before confirming.

## After a database restore

A restore to a moment before the owner pressed delete loses the closing day: the ministry would quietly be open again and never erased. So the restore record carries all three acts, each with ids and the day only, written in the same transaction as the act:

| Kind | Written when | Replayed as |
| --- | --- | --- |
| `ministry_closed` | the owner deletes | close it again, keeping the **original** day, so the 30 days do not start over |
| `ministry_reopened` | the owner undoes | reopen it |
| `ministry_erased` | the erase job finishes | run the same erase |

Records are replayed in order, so the last act wins. Replaying a closing also repeats the day-0 stops (nothing sends, invitations and connections revoked). A closing whose 30 days have passed is left to the erase job. The three kinds are approved (24 Dec) and ship with step 1, not after the erase job.

## Order of work (separate changes)

1. Closing and undo, with their two restore records: the state, the one "open?" function, every public read and job asking it, the screens. Tests: each public path before, during and after undo; no send after day 0; a restore to before the delete closes the ministry again.
2. The coverage list and test.
3. The erase job and its restore record, off; tested only on made-up data, with a second ministry that must be untouched.
4. Turning the job on: its own approval.

Migration numbers come from the coordinator.

## Founder's answers (24 Dec 2026, passed on by the coordinator)

1. People keep the courses and downloads they already have until day 30. Everything else closes on day 0.
2. The gift ledger and receipts are kept 10 years. A legal check is needed before launch.
3. Block lists stay as coded values only, with no name.
4. The restore record kinds `ministry_closed`, `ministry_reopened` and `ministry_erased` are approved: ids and the day only, replayed only after a restore.

The erase job is built switched off behind its own hard-off constant. Turning it on needs a separate yes.

The screens (the Settings row, the confirmation and the "closing on" screen, at 390 and 1440) are shown before review and reuse the account deletion screens.
