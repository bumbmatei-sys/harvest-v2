# Restore deletion record: design (U01-11)

Status: **design for review, nothing built.** Revised after the first review. Policy: [pack §4a](../../decisions/hc-02-policy-pack.md). Migration 0305.

## Problem

Erasing a person re-keys them and blanks audit targets on purpose. After a restore from an earlier backup nothing says who was erased, merged or withdrew, so they come back.

## Table

`restore_journal(seq bigserial, kind text, tenant_id uuid, scope_id text, subject_id text, into_id text, purpose text, channel text, day date)`.
- Row security enabled and forced; **no grant** to the app or worker role; no foreign keys; a checked list of kinds, so a new kind is one line, not a new table.
- `scope_id` is the community, or the owning account for personal items; `into_id` only for merges; `purpose` and `channel` only where the kind needs them.
- `day` is a UTC day. No names, addresses, free text, hashes, new ids or times.
- Written by definer triggers in the same transaction as the act. A failed insert fails the act.
- A row lives only until its export is confirmed, then is deleted.

`restore_epoch(id uuid)`: one row, replaced as the first step of every restore, so reused sequence numbers never collide.

## Kinds

All approved by the founder on 22 December 2026 ([pack §4a](../../decisions/hc-02-policy-pack.md)).

| Kind | Ids | Recorded from |
| --- | --- | --- |
| `contact_erased` | contact | `contacts.erased_at` set (old id, before the re-key) |
| `contact_merged` | from, into | the merge path; it sets a transaction flag so its internal erase records a merge, **not** an erase |
| `account_deleted` | account | insert into `account_deletions` |
| `consent_withdrawn` | contact, purpose, channel | withdrawn row in `contact_consents` |
| `connect_response_erased`, `connect_response_withdrawn` | response | the two Connect paths |
| `referral_withdrawn`, `referral_erased` | referral | referral paths (hc-18) |
| `contact_restricted` | contact | limits and objections |
| `newsletter_list_unsubscribed` | contact, list | a subscription set to `unsubscribed` by the person's link or the provider's event (no consent row is written for one list) |
| `newsletter_blocked` | contact, reason | hard bounce, complaint, unsubscribe from everything, or a staff block (`newsletter_subscribers.suppressed`, a hashed block record) |
| `community_email_blocked` | account, reason | community delivery feedback (the delivery names the account) |
| `community_email_off` | community, account | a member turns community email off |
| `ministry_member_removed` | account (ministry in `tenant_id`) | removal or leaving, collaborators included |
| `community_member_removed`, `community_member_banned` | community, account | removal, ban |
| `own_message_deleted`, `own_note_deleted`, `own_prayer_deleted`, `own_form_deleted`, `own_bio_message_deleted` | the row, plus its community or account | a person deleting their own item; message and prayer kinds split per table when built |

**Adding an own-item kind** is one line in the migration that brings the table: `SELECT public.restore_journal_own('public.<table>', 'own_<thing>_deleted'[, '<person column>', '<id column>']);`. Replay reads the registration from the table's trigger.

**Own-item kinds waiting for the founder's yes** (migration 0312; this list is what to approve):

| Kind | The person removed |
| --- | --- |
| `own_home_church_deleted` | their home church |
| `own_church_follow_deleted` | a church they followed |
| `own_minister_profile_deleted` | their minister profile |
| `own_discover_save_deleted` | something saved from Discover |
| `own_reminder_deleted` | a personal reminder |
| `own_pin_deleted` | a pin on a note, prayer or reminder |
| `own_note_folder_deleted` | a note folder (its notes stay, outside any folder) |
| `own_lesson_note_deleted` | a note on a course lesson |

A row made again after the day of the removal is left alone.

**Not recorded: unavailable-to-serve dates.** That table is keyed by ministry, person and date, with no row id, so a record would hold a calendar date besides ids.

**Address blocks are replayed from ids, not hashes.** Replay looks up the person's address in the copy, makes the block record the way the live path does (`newsletter_suppression_digests`, the community feedback hash) and sets the subscriber flag or subscription state. When the person or address is not in the copy, the mail provider's list covers it (replay step 7). Every block Harvest makes itself (unsubscribe, staff block, community email off) has an internal id; no address or hash is stored.

**Automatic-DM opt-outs: nothing to record yet, and a gap.** A STOP reply is matched and that one job skipped; nothing lasting is stored. It must be stored before automatic DMs are switched on (a blocking item in the activation register), and then adds a kind here.

Invitations to serve (0289, agreed with its builder; its migration calls `restore_journal_add`):
- `serving_ended` (the serving record in `subject_id`): an end date set in the past. Replay sets it again if the record is back and still open.
- `invite_blocked` (account in `subject_id`): "don't invite me again". Replay writes the block again.
- Pending invitations need no record: replay expires every pending one, always.

A lowered role or area permission is not a removal and is not recorded.

## Export

A worker job every 5 minutes (code and runbook only; creating the job and bucket waits for the founder):
1. takes **unexported rows** (not "after the last seq": a late commit would be skipped), `FOR UPDATE SKIP LOCKED`;
2. writes one object `epoch/first-seq-last-seq`, encrypted with a key kept only for this, never overwriting (`If-None-Match: *`); the job's storage credential can only add objects;
3. after the upload is confirmed, deletes those rows.

An object expires **30 days after its upload**, not after its newest row's day (see "Second restore"). The job alerts when the newest export is more than 15 minutes old while rows are waiting.

## Replay (restore runbook)

1. Restore into an isolated branch. App, workers, schedules, outbound mail and automatic DMs stay off.
2. Fetch the exported objects. **Skip every object whose upload was confirmed before the restore point** (with 5 minutes of margin, replaying when in doubt): its rows were committed before that, so the copy already has the act and everything done after it, including anything undone since. Also fetch the unexported tail from the old database if it is readable. If it is not, up to 5 minutes is lost: write it down and tell the founder.
3. New epoch.
4. Replay in `(export time, epoch, seq)` order through a **replay-only entry point** the app role cannot call, audited as a restore replay (never as an owner). Contact erasure goes through the server code, which opens sealed identifiers to scrub import rows.
5. Result of each row: applied, already absent, linked (a merge with an absent side), or **blocked** (for example a deletion that would leave no owner). The app stays closed until blocked is zero. A row already applied is skipped, so running twice is safe.
6. Delete the erased people's stored files; run retention; delete **all sessions and pending sign-in codes**; review restored jobs and outbox rows so mail already sent is not sent again.
7. **Hard step:** re-import the mail provider's bounce and complaint list. No sending of any kind restarts before it is in. If the list cannot be obtained, sending stays off and the founder is told.
8. Run the checks; open.

### Merges

`merge_contacts` moves the consents to the target without writing them again, so an id can stand for a person the copy knows by another id. Replay keeps a group of ids per person, built as merge rows are reached:
- a `contact_merged` row joins the groups of `from` and `into`, **whether or not either id exists in the copy**. Both present: merge them. Only one present: that contact stays the living person and answers to both ids.
- Every act the real merge carries to the survivor is held on the group: withdrawals, `contact_restricted` (0176) and both newsletter kinds (0073 moves subscribers). It applies to the contacts present now, and to any contact that joins the group later through a merge. The newsletter kinds record the contact id, not the subscriber id, for this reason.
- An erasure applies to every contact present in the group at that point.
- Rows are processed in order, so nothing reaches a contact through a link made after the act unless the real merge would have carried it there. An erased contact can never be merged afterwards.

### Withdrawals

`recorded_at` stays `now()`, as migration 0008 stamps it (true: it is recorded at the restore). The original day goes in `occurred_at`. No restored grant can then have a later `recorded_at`, so the withdrawal holds, and a new grant after opening wins again. It is skipped only if the copy has a grant for the same person, purpose and channel whose UTC days (`occurred_at` and `recorded_at`) are both **later** than the withdrawal's day: same day counts as withdrawn.

`guard_contact_child` requires `recorded_by` to be the acting user. It gets one narrow branch, as referrals have (0222): `recorded_by` may be null only for the replay function's owner with the notice version `restore-replay-v1`. Every reader of the ledger is checked to accept that version.

### Removals, restrictions and email settings

A removal, ban or "email off" applies only if the restored row is not newer than the act's day (a person added again later keeps their place). A later lifting of a ban or restriction is not recorded, so it stays in force after a restore: the safe direction, and the owner can lift it again.

### Second restore

Replay writes each row into the journal again with its **original day**, so it is exported again. Because an object lasts 30 days from upload, a copy restored a few weeks ago still has a record to replay if it is itself restored later. That meets "removed once no backup from before the deletion exists": the restored copy is such a backup.

## Tests (on a real earlier copy)

- Erase.
- Merge only (the living person keeps everything).
- Merge chains: the copy has the source only, then merge into a new id, erase it; the copy has the target only, the new source withdraws, then merges in; a two-step chain; an act on an unrelated id before a merge touches nobody else.
- Withdraw, then a later-day grant; a same-day grant; a new grant after opening.
- Removal followed by a re-add before the restore point; removed and re-added on the same day before the point.
- A restriction set and lifted before the point stays lifted; community email off and on again stays on.
- One-list unsubscribe, unsubscribe from everything, bounce, complaint and staff block, each restored from a copy without it.
- A contact new since the copy is restricted, then merged into an existing one: the survivor is restricted.
- Account deletion blocked as last owner.
- Two overlapping transactions around an export.
- Replay twice.
- Deletion on day 1, restore on day 28 from an older copy, first object expired on day 31, second restore on day 35 to a point before the replay: the person stays gone.
- No message is sent during any of it.

## As built (first version)

Differences from the text above, in `src/server/restore-journal/`:
- Replay needs no database functions of its own: the operator script runs as the table owner and lifts row security (and the consent provenance trigger) inside its one transaction, putting both back before it commits.
- Each export carries its own export time, and that time (not the store's upload time) is compared with the restore point.
- A replayed withdrawal uses notice version `notice-v1` with source "Restore replay"; no new notice version and no change to the guard.
- Address blocks: the subscriber flag, subscription state or community email setting is restored; the hashed address block itself comes back only with the provider's list.
