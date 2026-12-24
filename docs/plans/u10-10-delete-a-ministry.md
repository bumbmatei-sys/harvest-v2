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
| Public ministry page, link in bio, blog, event pages, give page, church directory entry, Discover listings | "not available", the same answer as an address that never existed |
| Public addresses and handles | held, so nobody else can take them |
| Forms, QR links, Connect intake, "Message me" | refuse new entries |
| Scheduled social posts, newsletters, automations, community email, reminders | cancelled or skipped; **nothing sends after day 0**, and jobs already queued check again before sending |
| Invitations (staff, members, volunteers, serving) | cannot be accepted |
| Connected accounts (social, mail, calendar, files) | revoked at the provider, fail closed, as account deletion does |
| Plan | cancelled. There is no payment provider yet, so today this only records it |

## The 30 days

- Staff and members can sign in and see one screen: the ministry is closing on a date. Only the owner can undo.
- Members and learners keep their own accounts, their Bible, notes, prayers and reading plans, which are not the ministry's.
- Their courses, downloads and community posts from this ministry are closed from day 0. **Question 1.**
- **Undo** (owner, fresh sign-in, type the name): the ministry reopens. Connected accounts must be linked again, cancelled sends stay cancelled, and pages come back as they were.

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
| The gift ledger and receipts | Bookkeeping and tax law of the ministry's country | **Question 2** |
| Suppression lists (email and newsletter blocks) | So a person who said stop is never mailed again | **Question 3** |
| Other audit rows | Existing rule | 12 months |

Kept rows are cut down to what the reason needs; contact details that are not part of a required record are removed.

## Sole owner and account deletion

Already true: account deletion is refused while the person is a ministry's only owner, and offers transfer. This adds the second way out: delete the ministry. **A closing ministry no longer blocks** its owner's account deletion; undo is then gone, so the account screen says so before confirming.

## After a database restore

A restore to a moment before the owner pressed delete loses the closing day: the ministry would quietly be open again and never erased. So the restore record carries all three acts, each with ids and the day only, written in the same transaction as the act:

| Kind | Written when | Replayed as |
| --- | --- | --- |
| `ministry_closed` | the owner deletes | close it again, keeping the **original** day, so the 30 days do not start over |
| `ministry_reopened` | the owner undoes | reopen it |
| `ministry_erased` | the erase job finishes | run the same erase |

Records are replayed in order, so the last act wins. Replaying a closing also repeats the day-0 stops (nothing sends, invitations and connections revoked). A closing whose 30 days have passed is left to the erase job. **New record kinds need the founder's approval**, and they ship with step 1, not after the erase job.

## Order of work (separate changes)

1. Closing and undo, with their two restore records: the state, the one "open?" function, every public read and job asking it, the screens. Tests: each public path before, during and after undo; no send after day 0; a restore to before the delete closes the ministry again.
2. The coverage list and test.
3. The erase job and its restore record, off; tested only on made-up data, with a second ministry that must be untouched.
4. Turning the job on: its own approval.

Migration numbers come from the coordinator.

## Questions for the founder

1. Do learners and buyers lose access on day 0, or keep what they already have until day 30? Recommendation: keep what they paid for until day 30, close everything else on day 0. (No real payments exist yet.)
2. How long to keep the gift ledger and receipts? This is a legal question; the 10-year audit period is the obvious candidate, but it should be checked for the countries served.
3. Keep block lists after erasing? Recommendation: yes, as hashes only, with no link to a name.
4. May the new restore record kinds `ministry_closed`, `ministry_reopened` and `ministry_erased` be added?
