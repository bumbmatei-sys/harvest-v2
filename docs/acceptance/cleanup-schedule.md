# The one clean-up schedule

Every clean-up the app promises runs from one job, `cleanup` (`src/worker/jobs/dispatch.ts`, once a day). The list is `src/server/cleanup/run.ts`. **It is off:** `CLEANUP_ENABLED`, the Worker cron and the queue are literal `false`, and the job runner still refuses anything but a local test database. Turning it on is the founder's decision and takes a reviewed change.

## How it behaves

- Each task is one entry, works in small batches and is safe to run again. A task that fails never stops the others; the job then reports failure.
- `cleanup_task_status` keeps, per task, the last run and the last success. A failed task, a task without a success for two days, or a provider release note waiting for two days is one `cleanup_alert` log line.
- `npm run cleanup:check` reads only. A schedule that stopped shows there after two days. Nothing sends the line anywhere yet: that needs a monitor.
- No task erases a ministry. That job stays off and is not in this list.

## What it adds

Migration `0442` (number provisional): expired "Message me" requests; newsletter sign-ups never confirmed (30 days); the pasted-in cells of imports (90 days); the content of raw provider callbacks (30 days; hash and ids stay); sign-in and rate counters (1 day); uploads never finished (1 day); the stored copy of a team photo taken back; and, once files can be deleted, their objects 30 days later. The rest are the existing functions, reused.

The two tests in `tests/integration/cleanup-schedule.test.ts` fail when a limit in the privacy draft or a row of the policy pack's retention table has no task.

## To join

| Comes with | What the schedule does | Still needed then |
| --- | --- | --- |
| Booking (#1096) | calls `booking_cleanup(30, 12)` once it exists | nothing |
| Delete a file (#1109) | erases objects 30 days after `deleted_at` once the column exists | a test with a real deleted file |
| One-time form keys (#1107) | calls `request_repeats_clear()` once it exists | an owner policy on `request_repeats` and the worker's grant: the table forces row security, so as written the function deletes nothing |

## Not covered

- Provider release notes: social notes are retried only with the test provider, and office notes have no provider in the worker yet. Waiting notes raise the alert meanwhile.
- A raw social or ad callback row holds ids and hashes, no content, so nothing is emptied there.
- Backups are the database host's.
