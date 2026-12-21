# R5-5 Prayer

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (Personal → Prayer).

## Delivered
- `/account/prayer`: a private prayer list. A "Today's prayers" panel (progress bar, "n of m", Private · Only you, **Pray next**), chips All, Active and Answered, rows with an Answered tag or a check once prayed today, a round add button, and sheets to read a prayer (I prayed today / Undo, Mark answered / Return to active, Edit prayer, Delete prayer with a confirmation) and to add or edit one (Prayer for, Details).
- **Migration 0264 `personal_prayers`**: user-owned (`user_id`, id, title, body, `answered_at`, `last_prayed_on`, version, timestamps), row-level security by user (the policy and grants of personal notes), cascade on user delete, and the account **export** (`personalPrayers`) and **delete** functions patched to include and erase it. Production migrations are not applied by this PR.
- `/api/account/prayers`: GET (the person's list), POST (`create`, `save`, `prayed`, `answered`, `delete`; optimistic `version`). "I prayed today" accepts only today's date in some time zone. Role-matrix and launch-gate rows added.

## Evidence
e2e `r5-prayer` (390 px, axe light and dark, 44px: empty, form, list, detail; add two prayers, pray, mark answered, chips, reload, edit, delete). Integration: `your-data-coverage`, `your-data-export`, `your-data-delete` include the new table.

## Not delivered
The personal-app navigation entry for Prayer and its Create row (R5-1, R1's shell work); the page opens at `/account/prayer`. No reminders or push (backend-blocked).
