# Restore deletion record: design (U01-11)

Status: **design for review, nothing built.** Policy: [pack §4a](../../decisions/hc-02-policy-pack.md). Migration 0283 (provisional).

## Problem

Erasing a person re-keys them and blanks audit targets on purpose. After a restore from an earlier backup nothing says who was erased, merged or withdrew, so they come back.

## Table

`restore_journal(seq bigserial, kind text, tenant_id uuid, subject_id text, into_id uuid, purpose text, channel text, day date)`.
- Row security enabled and forced; **no grant** to the app or worker role; no foreign keys; checked list of kinds; `into_id` only for merges, `purpose`/`channel` only for contact withdrawals.
- No names, addresses, free text, hashes, "new" ids or times.
- Written by definer triggers in the same transaction as the act. A failed insert fails the act.
- A row lives only until its export is confirmed, then is deleted.

`restore_epoch(id uuid)`: one row, replaced as the first step of every restore, so reused sequence numbers never collide.

## Kinds

| Kind | Recorded from | Note |
| --- | --- | --- |
| `contact_erased` | `contacts.erased_at` set (old id, before the re-key) | |
| `contact_merged` | the merge path (from, into) | merge sets a transaction flag so its internal erase records a merge, **not** an erase |
| `account_deleted` | insert into `account_deletions` | |
| `consent_withdrawn` | withdrawn row in `contact_consents` (contact, purpose, channel) | includes newsletter and community unsubscribes where they write consent |
| `connect_response_erased`, `connect_response_withdrawn` | the two Connect paths | |
| `referral_withdrawn`, `referral_erased` | referral paths (required by hc-18) | |
| `own_deletion` | a person deleting their own sent message, private note, prayer, form or bio message | the row's id and a sub-kind |

**Not covered by the approval, so left out until the founder says:** access removals (removed member, revoked collaborator, banned person), contact restrictions and objections (0176), newsletter hard bounces and complaints, automatic-DM opt-outs, community email preferences that write no consent. Without them a restore can undo them.

## Export

A worker job every 5 minutes (code and runbook only; creating the job and bucket waits for the founder):
1. takes **unexported rows** (not "after the last seq": a late commit would be skipped), `FOR UPDATE SKIP LOCKED`;
2. writes one object `epoch/first-seq-last-seq`, encrypted with a key kept only for this, never overwriting (`If-None-Match: *`); the job's storage credential can only add objects;
3. after the upload is confirmed, deletes those rows.

Objects expire 30 days after their newest row's day. The job alerts when the newest export is more than 15 minutes old while rows are waiting.

## Replay (restore runbook)

1. Restore into an isolated branch. App, workers, schedules and outbound mail stay off.
2. Fetch the exported objects, plus the unexported tail from the old database if it is readable. If it is not, up to 5 minutes is lost: write it down and tell the founder.
3. New epoch.
4. Replay in `(export time, epoch, seq)` order through a **replay-only entry point** the app role cannot call, audited as a restore replay (never as an owner). Contact erasure goes through the server code, which opens sealed identifiers to scrub import rows. Merges replay as merges.
5. A withdrawal is written with its original day. If the restored data has a grant for the same person, purpose and channel on a **later** day, skip it; same day or earlier, withdraw. A row already present is skipped (safe to run twice).
6. Result: applied, already absent, **blocked** (for example a deletion that would leave no owner). The app stays closed until blocked is zero.
7. Delete the erased people's stored files; run retention; delete **all sessions and pending sign-in codes**; review restored jobs and outbox rows so mail already sent is not sent again; owners confirm their member lists (access removals are not recorded); run the checks; open.

Point to settle in review: the consent clock guard (0008) stamps `recorded_at` itself; the replay entry point needs a narrow way to set the original day.

## Tests (on a real earlier copy)

Erase; merge then erase; merge only (the living person keeps everything); withdraw then a later grant, and a same-day grant; account deletion blocked as last owner; two overlapping transactions around an export; replay twice; a second restore after the first; no message sent during any of it.
