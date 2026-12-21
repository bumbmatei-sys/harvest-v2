# R5-8 Calendar

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (Personal → Calendar: `calendar()`, `eventForm()`).

## Delivered
- `/account/calendar`: the month and year with previous week, Today and next week, a week strip (Sunday first) with a dot on days that have something, Day and Week chips, and that day's (or week's) items: the published events the person is going to, their private reminders, and the prayers they prayed that day (the day a prayer was last marked "I prayed today", from the prayer list, migration 0264). An event opens on its community page; a reminder opens a sheet to mark it done or delete it (confirmation). A round plus adds a reminder (title, date, optional time) through a sheet. The personal Apps grid's Calendar tool now opens this page.
- **Migration 0266 `personal_reminders`**: user-owned (`user_id`, id, title, `due_on` date, `due_time` "HH:MM" or null, `done_at`, version, timestamps), row-level security by user (the policy and grants of personal notes and prayers), cascade on user delete, and the account **export** (`personalReminders`) and **delete** functions patched to include and erase it. Production migrations are not applied by this PR.
- `/api/account/calendar` (GET, a range of at most 100 days: events read through each joined community's member event list, as the Events tab, filtered to RSVP "going", and the reminders in the range) and `/api/account/reminders` (POST: `create`, `done`, `delete`; optimistic `version`). Role-matrix and launch-gate rows added.

## Evidence
e2e `r5-calendar` (390 px, axe light and dark, 44px: empty, form, day, week, detail; add two reminders, Day and Week, mark done, reload, delete, a bad range answers 400). Unit `personal-calendar` (day arithmetic). Integration: `your-data-coverage`, `your-data-export`, `your-data-delete`, `launch-gate-roles` and `launch-gate-roles-account` include the new table and routes.

## Not delivered
A prayer shows only on the day it was last prayed (the prayer list keeps one date per prayer); there is no schedule for prayers. Events the person is going to are not seeded in the e2e (the events read is the existing one); a reminder has no push or email.
