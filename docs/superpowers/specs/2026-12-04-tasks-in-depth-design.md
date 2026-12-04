# Tasks in depth: projects, board, subtasks, repeat, assignment and calendar

Design spec, 4 Dec 2026. Documentation only: no app code, migration, route or visual change ships with this file. The kit item approval list for the screens is [`docs/plans/tasks-in-depth-kit-list.md`](../../plans/tasks-in-depth-kit-list.md); the founder approved its 5 new items on 4 Dec 2026 (section 14); each PR that uses an item still records it in `kitApprovals` and the provenance files.

Read with: `CLAUDE.md`, `docs/design-system.md`, `docs/plans/studio-admin-adoption.md`, `docs/plans/shadcnuikit-adoption.md`, `docs/plans/harvest-mobile-kit-item-list.md`, `docs/plans/harvest-mobile-port-plan.md`.

## 1. Founder decisions (4 Dec 2026, decision form)

Tasks gets:

1. **Projects** that group tasks (the prototype's examples: Ministry, Outreach, Admin). Each project has **List**, **Board** (To do / In progress / Done, drag cards between columns) and **Calendar** views.
2. **Subtasks** (a checklist inside a task) and **repeat** (daily, weekly, monthly).
3. **A board for all tasks**, not only campaign tasks.
4. **Calendar and links.** Due tasks show in the Office Calendar. A task can link to an **event, campaign, community or course**, besides the existing person, organization and deal links.
5. **Assignment.** Several assignees, **or** a role (for example "All admins", "Welcome team"), plus **watchers** who get updates.

Phone decisions, same day:

- The top section pill's selected segment shows the page name ("Tasks"). The visible page title row is gone.
- The Tasks phone toolbar is **one row**: the Today / Upcoming / All / Completed chips, a filter button and a + button, with search under it.
- The floating + next to the bottom page pills shows **only on section dashboards**. Tasks has its own +.

## 2. What exists today (main at `dcc11d1`)

| Area | Today | File |
| --- | --- | --- |
| Table | `crm_tasks`: title, body (notes), status `open`/`done`, priority `none`/`low`/`medium`/`high`, `due_at` (timestamp), **one** `assignee_user_id`, optional contact / company / opportunity links, `completed_at`, `archived_at`, `version`. RLS: tenant only (0019). No DELETE grant: tasks are archived. | `src/db/schema.ts`, `drizzle/0018`, `0019`, `0020` |
| Server | Create, update (versioned, one audit action and outbox event per kind of change), list with URL filters (assignee, status, due, related, q, sort, 20 per page), related tasks, in-app notifications (`task_assigned`, lazy `task_due` / `task_overdue`, per-user preferences). | `src/server/crm-tasks.ts`, `src/lib/crm-tasks.ts` |
| Permissions | `tasks:read` (every role), `tasks:write` (owner, admin, member), both in the **crm** access area for collaborators. | `src/lib/permissions.ts`, `src/lib/access-areas.ts`, `src/server/feature-access.ts` |
| API | `GET/POST /api/workspaces/[tenantId]/crm/tasks`, `GET/PATCH …/crm/tasks/[taskId]`. | `src/app/api/workspaces/[tenantId]/crm/tasks` |
| Screens | `/workspaces/[tenantId]/crm/tasks` (Office group in the navigation since 24 Nov). `TaskRows` (derived from `todo-app6`), `TaskToolbar` (phone chips via `ChipRow`, filter sheet, search under it), `TaskDialog` (create/edit dialog with the person/organization pickers), `RelatedTasks`, `NotificationsMenu`. | `src/components/crm/tasks/*` |
| Campaign boards | `campaign_boards` (one per department plus a campaign-wide board), `campaign_tasks` (`todo`/`in_progress`/`done`, position, one assignee, due **date**), milestones. Deliberately separate from `crm_tasks` (founder approval 26 Nov). UI: the shared `KanbanBoard` (`src/components/board/kanban-board.tsx`, derived from `kanban-board3`). | `src/server/campaign-boards.ts`, `src/components/campaigns/campaign-boards.tsx` |
| Calendar | Office Calendar is the member's **personal** connected calendar (month, week, day, agenda, availability) with an optional read-only overlay of scheduled social posts as an extra "source". It renders only when a calendar is connected. Shared grids: `MonthCalendar` (`src/components/events/month-calendar.tsx`), `WeekView`, `AgendaView`. | `src/components/office/calendar/*` |
| Roles and teams | Ministry roles: owner, admin, member, viewer, collaborator (+ per-area grants), guest. Volunteer roles (`volunteer_roles`, with `volunteers.user_id` for people who have an account). Campaign departments (leader/member) and the campaign follow-up team. Community membership roles. No general "team" table. | `src/db/schema.ts` |
| Prototype | `harvest-mobile` `src/harvest/office.js` at `b0e3015`: tasks with project, repeat, subtasks, notes, assignee; Today / Upcoming / All / Completed filter; project sheet; full-screen task editor with Save pill, subtasks checklist with add row, Delete. | read-only reference |

Open PRs that touch the same files and must land first or be rebased on: **#422** (M5a Office Mail and Calendar on phones: `task-dialog.tsx`, `task-toolbar.tsx`, `calendar-workspace.tsx`, `week-view.tsx`), **#418** (phone menu default layout). Migration `0192_discover_price_ron` (merged with #420) is the last journal entry on main, so this work's migrations are candidates from **`0193`** onwards (candidates, not reservations; reconcile with the journal and open PRs before each PR).

## 3. Reuse decisions

- **Campaign boards keep their own tables.** The 26 Nov approval keeps `campaign_tasks` campaign-scoped (departments, milestones, no CRM links). Moving them into `crm_tasks` would change an approved model and the campaign dashboard. Decision 3 ("a board for all tasks") is met by giving **Office tasks** a board, for all tasks and per project. Two kinds of task stay: campaign board tasks (inside a campaign) and Office tasks (which may *link* to a campaign, section 7). The board UI is the same shared `KanbanBoard`, so there is one board component, not two. Unifying the two task tables is left for later (founder decision 4 Dec, section 14).
- **One task table.** Projects, subtasks, assignees, watchers and links extend `crm_tasks`; nothing duplicates it. Route and permissions stay (`/crm/tasks`, `tasks:*`).
- **Shared components reused:** `KanbanBoard`, `MonthCalendar`, `AgendaView`, `WeekView` (Office Calendar only), `ChipRow`, `PhoneRoundButton`, `PhoneBackButton`, `Sheet` bottom sheets, `RecordPicker`, `SearchableSelect` (extended with option groups for the role picker), `StatusTracker`, `UserAvatar`, `EmptyState`, `ConfirmDialog`, `useUnsavedChangesGuard`, `StickySaveBar` (desktop), `RelatedTasks`, `NotificationsMenu`. No module-specific copy of any of these.
- **Editor:** the current `TaskDialog` becomes `TaskEditor`: a right-side sheet on desktop (layout of the approved `todo-app6`) and a full-screen view on phones (prototype `taskForm`). Same form, same submit, two presentations.

## 4. Data model

All new tables are tenant-scoped with a composite `(tenant_id, id)` key, like the rest of the schema. Limits are enforced in the server and by `check` constraints where a row count is not involved.

### 4.1 Projects: `task_projects` (new)

| Column | Type | Notes |
| --- | --- | --- |
| `tenant_id`, `id` | uuid | PK `(tenant_id, id)` |
| `name` | text | 1 to 80 characters, trimmed; unique per ministry among active projects (`lower(name)` partial unique index where `archived_at is null`) |
| `color` | text | one of the accent support token keys in the theme registry (`--accent-support-N`, no hex), so all 12 future palettes inherit it; default the first key |
| `position` | integer | order on the projects page, ≥ 0 |
| `archived_at` | timestamptz | archive instead of delete |
| `created_by`, `created_at`, `updated_at`, `version` | | as elsewhere |

At most 100 active projects per ministry. No members list on a project: every member who can read tasks sees every project (same as tasks today). No seeded projects; the empty state offers Ministry, Outreach and Admin as one-tap suggestions (localized names) (founder decision 4 Dec: yes).

### 4.2 Changes to `crm_tasks`

| Column | Change |
| --- | --- |
| `status` | Allow `in_progress`: check becomes `status in ('open', 'in_progress', 'done')`. Stored `open` keeps meaning **To do**, so no data is rewritten. "Open" in filters and counts means *not done* (`open` or `in_progress`). The `completed_at` check is unchanged. |
| `project_id` | uuid, nullable, FK `(tenant_id, project_id)` → `task_projects`. A task in an archived project keeps the link; the project is shown as archived. |
| `board_position` | integer ≥ 0, default 0. Order inside a column of a **project** board. Index `(tenant_id, project_id, status, board_position)`. |
| `repeat` | text `none` / `daily` / `weekly` / `monthly`, default `none`. Check: `repeat = 'none' or due_at is not null`. |
| `series_id` | uuid, nullable. Set when repeat is turned on: the first task's `series_id` is its own `id`, and every later occurrence copies it. Partial unique index `(tenant_id, series_id) where status <> 'done' and archived_at is null`: one open occurrence per series. |
| `assignee_role` | text, nullable: `admins` (owners and admins) or `members` (owners, admins and members). |
| `assignee_volunteer_role_id` | uuid, nullable, FK `(tenant_id, assignee_volunteer_role_id)` → `volunteer_roles`. |
| `assignee_user_id` | **Kept, no longer written** after T1b. Its values are copied into `crm_task_assignees` by the migration; every reader moves to the join table in the same PR (`crm-tasks.ts`, `crm-reports.ts`, `dashboard-data.ts`, `home-overview.ts`, `ai/crm-tools.ts`, `ai/page-context.ts`). A later cleanup migration drops it, so a rollback of T1b stays safe. |
| Links (T3) | `event_id`, `campaign_id`, `community_id`, `course_id` (section 7). |

Checks: `num_nonnulls(assignee_role, assignee_volunteer_role_id) <= 1`. "People **or** a role" (no rows in `crm_task_assignees` while a role is set) is enforced in the server under the task's row lock and by a deferred constraint trigger on both tables.

### 4.3 Subtasks: `crm_task_subtasks` (new)

`tenant_id`, `id`, `task_id` (FK to the task, cascade), `title` (1 to 200, trimmed), `done` boolean, `done_at`, `done_by`, `position`. Check: `done = (done_at is not null)`. At most 50 per task. Subtasks are saved with the task (section 9: full list under the task's version), so the task's `version` and `updated_at` move on every subtask change and one audit row (`task.subtasks`) records counts, never titles.

### 4.4 Assignees: `crm_task_assignees` (new)

`tenant_id`, `task_id`, `user_id`, `added_by`, `created_at`. PK `(tenant_id, task_id, user_id)`. FK `(tenant_id, user_id)` → `workspace_members` **on delete cascade**: a person who leaves the ministry drops off the task (audited by the membership change, not per task). At most 10 per task. Index `(tenant_id, user_id, task_id)` for "assigned to me".

### 4.5 Watchers: `crm_task_watchers` (new)

Same shape as assignees, at most 25 per task, cascade on membership removal. The creator is added as a watcher by default when they are not an assignee (they can remove themselves).

### 4.6 Notifications

`crm_notifications` gains the kind **`task_updated`** (watchers). Its check constraints extend the existing task branch (`task_id` set, `due_at` null). A partial unique index `(tenant_id, task_id, recipient_user_id) where kind = 'task_updated' and read_at is null` keeps **one unread update per task and person**: further changes before it is read are absorbed (`insert … on conflict do nothing`). `task_assigned` is reused for people and role assignment.

### 4.7 Migrations

| PR | Candidate | Contents |
| --- | --- | --- |
| T1a | `0193_task_projects` | `task_projects`; `crm_tasks` status, `project_id`, `board_position`, `repeat`, `series_id`; `crm_task_subtasks`; RLS, grants, indexes |
| T1b | `0194_task_assignment` | `crm_task_assignees` (with the copy of `assignee_user_id`), `crm_task_watchers`, `assignee_role`, `assignee_volunteer_role_id`, the role-member definer functions, `task_updated` |
| T3 | `0195_task_links` | `event_id`, `campaign_id`, `community_id`, `course_id` with FKs and partial indexes |

Merged migrations are never renumbered; numbers are re-checked against `drizzle/meta/_journal.json` on main and open PRs before each PR.

## 5. Status, board and repeat rules

- **Columns.** To do = `open`, In progress = `in_progress`, Done = `done`. The same labels as campaign boards (shared messages).
- **Moving a card** is one request: status and target index, under the task's version. Moving into Done completes the task (and creates the next occurrence of a repeating task); moving out of Done reopens it.
- **Project board:** cards in a column are ordered by `board_position`; reordering inside a column renumbers that column in one statement (as campaign boards do). Up to 200 cards per open column; Done shows the 50 most recently completed, with "Show more".
- **All-tasks board:** the same three columns over every task the filters return (default: assigned to me, any project). Cards are ordered by due date; moving between columns is allowed, reordering inside a column is not (positions belong to a project).
- **Repeat.** Completing a repeating task, in the same transaction: marks it done; creates the next occurrence with the same title, notes, priority, project, assignees or role, watchers and links, its subtasks copied **unticked**, and `series_id` kept; `due_at` advances by one day, week or month (month clamps to the last day, so 31 Jan → 28/29 Feb), repeated until it is on or after the start of today in the task time zone, keeping the time of day. Reopening a completed occurrence does not remove the next one (the partial unique index then blocks a second open occurrence: the server returns a clear conflict). Setting repeat to none ends the series. Archiving an occurrence does not create a new one.
- **Time zone:** the same zoned-day helpers the task list uses today (`src/lib/crm-tasks.ts`, `CRM_TIME_ZONE`, currently one fixed zone). Moving tasks to each ministry's own time zone is a separate follow-up, not part of this work.

## 6. Assignment, roles and watchers

- **People:** 0 to 10 ministry members. Anyone currently a member may be chosen (today's rule); the picker lists members by name only.
- **Role:** exactly one of: **Admins** (owners and admins), **Members** (owners, admins and members) or a **volunteer team** (an active, non-archived volunteer role). Membership is resolved **when read**, not copied: whoever holds the role now sees the task under "Assigned to me" and can complete it; one completion closes it for everyone.
- Volunteer team members are the role's `volunteers` rows that have a `user_id` and are active today (`start_date <= today` and no past `end_date`). Contact-only volunteers have no account and cannot be assigned.
- **Definer functions** (no new grant on volunteer tables to the task code): `public.task_role_members(tenant, role_kind, volunteer_role_id)` returns user ids; `public.my_task_roles(tenant)` returns the caller's role kinds and active volunteer role ids. Both are `SECURITY DEFINER`, tenant-checked against `app.tenant_id` and `app.user_id`, `search_path` pinned.
- **Picker visibility:** ministry roles are always offered; volunteer teams are offered when the editor can view volunteers (volunteers area), otherwise only an already chosen team is shown, by name.
- **Watchers:** anyone who can read tasks may watch or unwatch **themselves** (viewers included). Writers may add or remove other members as watchers. Assignees do not need to watch to be notified of assignment.
- **"Assigned to me"** = a row in `crm_task_assignees` for me, **or** `assignee_role` in my role kinds, **or** `assignee_volunteer_role_id` in my active volunteer roles. Filter values: `me`, `any`, `none` (no people and no role), a member id, `role:admins`, `role:members`, `role:<volunteer role id>`, and `watching`.

### Notifications (in-app only)

| Event | Who | Kind |
| --- | --- | --- |
| Assigned (people added) | each new assignee except the actor | `task_assigned` |
| Assigned to a role | current role members except the actor, up to 200 (beyond that, nobody is notified; the task still appears in their list) | `task_assigned` |
| Due / overdue | everyone assigned (people or current role members), generated lazily on load as today, honouring each person's due/overdue preferences | `task_due`, `task_overdue` |
| Status change, completion, reassignment, due date change, subtasks change, link change | watchers except the actor, one unread notice per task (4.6) | `task_updated` |

**Privacy:** notifications are **in-app only** until email activation is separately approved (no email, push or webhook). Notice rows hold ids and a kind, never the task title or notes; the bell renders the title through the recipient's own read access.

## 7. Links to event, campaign, community and course (T3)

- New nullable columns on `crm_tasks`, each FK `(tenant_id, x_id)` to: `events`, `campaigns`, `communities`, `catalog_items` (course only: `kind = 'course'` checked by the server under a share lock, as deals are today). One of each kind at most, independent of each other and of the existing person / organization / deal links (same model as today).
- On delete of an event, the link clears (`ON DELETE SET NULL (event_id)`; needs PostgreSQL 15+, to be confirmed on the database in T3). Campaigns, communities and courses are archived, not deleted: the link stays and shows the archived state.
- **Writing a link** requires `tasks:write` **and** read access to the target's module (`campaigns:read`, `communities:read`, `catalog:read`, and the events read permission), checked in the server.
- **Reading:** the label is shown only if the viewer may read that module; otherwise the row shows "Linked event" (or campaign, community, course) without a title. No new read path into those modules.
- Linking an archived campaign, community or course is refused, like an archived deal.
- Outbox and audit carry ids only.
- **Reverse panels** (the linked event, campaign, community or course showing its tasks with the existing `RelatedTasks`) are in scope as T3b (founder decision 4 Dec), kept as a separate PR so T3 stays reviewable.

## 8. Permissions and RLS

- **Tasks move to the office access area** (founder decision 4 Dec). `tasks:read` reads; `tasks:write` creates, edits, moves, assigns and manages projects and subtasks. Both map to the **office** area in `src/lib/access-areas.ts` / `src/lib/permissions.ts`, and `src/server/feature-access.ts` reports Tasks under office.
- **Existing collaborator grants:** T1a migrates them so nobody gains or loses task access: a collaborator who today has `crm=view` gets at least `office=view` for tasks, and `crm=manage` gets at least `office=manage` for tasks, without widening any other office feature (mail, calendar, files). If the office area cannot express a tasks-only grant, T1a adds a tasks sub-grant rather than widening office; the mapping and its tests get senior review. Owners, admins and members are unchanged.
- **Links to CRM records under office access:** a viewer with office access but no CRM read sees "Linked person", "Linked organization" or "Linked deal" without the name, the same rule section 7 applies to event, campaign, community and course links. The server resolves labels only after checking the viewer's CRM read; list, board, calendar and notification payloads follow the same rule.
- Self-watch is the one write a reader may do: allowed by RLS when `user_id = app.user_id`, and by the server with `tasks:read`.
- **New tables** (`task_projects`, `crm_task_subtasks`, `crm_task_assignees`, `crm_task_watchers`): `ENABLE` and `FORCE ROW LEVEL SECURITY`; SELECT for the tenant through `public.access_role(tenant, user, 'office', role)` readers (or the tasks sub-grant, per the mapping above); INSERT / UPDATE / DELETE for writers (`owner`, `admin`, `member`, or a collaborator with office/tasks manage), except the self-watch rule above. Column-level UPDATE grants only; `task_projects` has no DELETE grant (archived).
- **`crm_tasks`** keeps its tenant policy; new columns get column UPDATE grants. Tightening `crm_tasks` itself to `access_role` (as campaign tables do) is recommended as a separate hardening PR, not mixed into T1.
- Every server function runs through `withTenant(..., permission)` and checks: same-tenant project, members, volunteer role, link targets; row lock and version for every change.
- Erasure: unchanged (erasing a person unlinks the task). Membership removal cascades assignees and watchers. Retention: unchanged.

## 9. API

All under `/api/workspaces/[tenantId]/crm/`, JSON, CSRF and rate limits as the existing task routes; 409 `stale` on version mismatch.

| Method and path | Purpose | PR |
| --- | --- | --- |
| `GET tasks` | List. Adds `project` (`all`, `none`, id), `status` (`open` = not done, `todo`, `in_progress`, `done`, `all`), `due` adds `by_today` (overdue + today, the phone Today chip), assignee values of section 6. | T1a/T1b |
| `POST tasks` | Create. Adds `projectId`, `status`, `repeat`, `subtasks[]` (titles), `assigneeIds[]` or `assigneeRole`, `watcherIds[]`. `assigneeUserId` stays accepted for one release and maps to `assigneeIds`. | T1a/T1b |
| `GET tasks/[taskId]` | One task with subtasks, assignees or role, watchers, links, `watching` for me. | T1a |
| `PATCH tasks/[taskId]` | Update under `version`. Subtasks are sent as the full list (`id` for kept rows, no `id` for new), replacing the old list in one transaction. | T1a/T1b |
| `POST tasks/[taskId]/move` | `{ status, index?, version }`. Board drag and keyboard move. | T1a |
| `PUT` / `DELETE tasks/[taskId]/watch` | Watch or unwatch myself. | T1b |
| `GET tasks/board` | `{ columns: [{ status, tasks, total }] }` with the list filters; `project` scopes to one project. | T1a |
| `GET tasks/calendar` | `from`, `to` (≤ 62 days), `project`, `scope` (`mine` default, `all`). Tasks with a due date in range, not archived; title, status, due, project colour, priority. | T1a (used by T2b, T3) |
| `GET tasks/assignable` | Members (id, name) and role options (ministry roles, volunteer teams when allowed). | T1b |
| `GET` / `POST task-projects`, `PATCH task-projects/[projectId]` | List with open and done counts; create; rename, colour, position, archive or restore under `version`. | T1a |

The task routes keep their URL under `crm/` (the page stays `/crm/tasks`). Outbox events gain `projectId`, `assigneeIds`, `assigneeRole`, `repeat`, never titles or notes.

## 10. Calendar integration (T3)

- **Office Calendar:** a **Tasks** source next to the calendars and the social overlay, with the same source chips and a "Show tasks" switch (desktop toolbar; phone calendars sheet from #422). URL `tasks=1`. Reads `GET crm/tasks/calendar?scope=mine` (assigned to me directly or by role, or watching) for the visible range. Month: a chip on the due day (check icon, title, done struck through). Week / day: a chip at the due time, or in the all-day row when the time is midnight. Agenda: rows mixed with events by time. Tapping a chip opens the task editor; the overlay is read-only (no drag to reschedule).
- **No connected calendar:** today the page shows only the connect card. T3 lets the grid render with Harvest sources (tasks, and social posts where allowed) and shows the connect card above it. This is a behaviour change to the Office Calendar gate and is called out in the PR.
- **Gate:** the Tasks source appears only with `tasks:read`.
- **Project calendar view** (T2b): a month grid of the project's tasks by due date (`MonthCalendar`), with the chosen day's tasks listed under it on phones (as #422 does for events); desktop adds the agenda list. Tapping a day with `tasks:write` starts a new task due that day.

## 11. Screens

Layout follows the prototype (`office.js` `tasks`, `taskRow`, `taskForm`, project sheet; Eden references `37-board-view-options` and `39-board-grid` for the view menu and the project grid). Style is Studio Admin through shared components. Copy is short: no helper paragraph under fields; necessary constraint and privacy notes only. User-facing text says "ministry"; no vendor names.

### Phone (below 1024px)

- **Header:** the section pill's selected segment reads **Tasks**; no title row in the page (the h1 stays for screen readers).
- **Toolbar (one row):** chips **Today** (overdue and today) · **Upcoming** · **All** · **Completed**, then the round **filter** button (dot when a filter other than the defaults is on), then the round **+** button (new task). **Search** full width under the row. The floating + by the bottom page pills is hidden here (it shows only on section dashboards, a shell rule).
- **Filter sheet:** *Layout* List / Board / Calendar · *Project* All projects, each project with its colour, "Manage projects" · *Assigned* Me, Anyone, Unassigned, Watching, each member, each role · *Sort* · Reset.
- **List row** (prototype `taskRow`): round check (44px hit area), title, meta line: due (red when overdue, "Today"), project, subtasks done/total, assignee name or "+2" or the role name, repeat icon; priority flag at the end. Tap opens the editor.
- **Board:** one column per screen width with snap scrolling, column header with count; long-press to drag; each card's menu has "Move to" for every column (keyboard and accessibility path).
- **Calendar:** month grid with dots, the chosen day's tasks under it.
- **Projects:** full-screen grid of square tiles in the project colour with the name under each (Eden 39 layout), "Layout" menu for List / Grid (Eden 37), + to add a project; tile menu Rename, Colour, Archive.
- **Task editor (full screen):** round back button, title "New task" or "Task details", Save pill. Fields: Task · Due date (and optional time) · Priority · Project · Assigned to (People or Role, one picker with two tabs) · Repeat · Subtasks (checklist with tick, remove, "Add a subtask" row, drag to reorder) · Notes · Watchers (with "Watch" for myself) · Linked to (person, organization, deal; event, campaign, community, course after T3) · Delete (archive) at the bottom. Back with unsaved changes asks to save or discard (shared guard; the prototype's on-device draft is not ported, so notes never sit in device storage).

### Desktop (1024px and up)

- **Tasks page:** Studio Admin page header (title, count, New task), a view switch **List / Board / Calendar**, the project select, the existing filters (assignee with roles and Watching, status, due, related, sort) and search, then the view. URL keeps every choice (`view`, `project`, filters).
- **List:** existing card with `TaskRows`, extended with project chip, subtask count, assignee avatar group (or role badge), repeat icon.
- **Board:** shared `KanbanBoard` with the three columns, card menu (Open, Move to, Archive), per-column add with `tasks:write`.
- **Calendar:** `MonthCalendar` plus agenda list.
- **Projects page** (`/crm/tasks/projects`): project cards (name, colour, open and done counts with a progress bar, assignee avatars), New project dialog (name, colour), card opens `/crm/tasks?project=<id>`.
- **Task editor:** right-side sheet (approved `todo-app6` layout) with the `StatusTracker` for To do / In progress / Done at the top, the same fields as the phone editor, and the sticky save bar.

Every screen: light and dark, 44px tap targets below 1024px, keyboard paths for drag (the `KanbanBoard` already has them), no horizontal page scroll, screen-reader announcements through i18n messages.

## 12. Privacy and safety

- Watchers' and assignees' notifications are **in-app only** until email activation is approved; nothing is sent outside Harvest. No webhooks or outbound messages beyond the existing internal outbox (ids only).
- Task notes and subtask titles never enter audit metadata, outbox payloads, notifications or logs (lengths and counts only), as today.
- Links show a module's record title only to viewers who can read that module.
- Role assignment reveals to the editor only role names and, for volunteer teams, nothing about the volunteers beyond what the volunteers area already shows them.
- No real data, deployment or production migration is implied by this spec.

## 13. Out of scope

- Comments on tasks, attachments, time tracking, dependencies, custom statuses or columns, Gantt or timeline views, templates.
- Repeat patterns beyond daily, weekly and monthly (no "every 2 weeks", weekdays only or end dates).
- Email, push or digest notifications; external calendar write-back (tasks are not written to the connected calendar).
- Per-project privacy or project members.
- Moving campaign board tasks into Office tasks.
- Drag to reschedule in the Office Calendar.
- Offline or on-device task drafts.

## 14. Founder decisions on the open questions (4 Dec 2026, decision form)

1. Campaign board tasks stay **separate** from Office tasks; unifying them is a later decision.
2. Tasks **move to the office access area** (the founder did not keep the crm option). T1a must include the grant change and tests showing that existing crm task access is mapped without anyone losing or gaining access unexpectedly; senior review covers it.
3. Reverse "Tasks" panels on events, campaigns, communities and courses: **yes** (T3b is in scope).
4. Seeded project suggestions (Ministry, Outreach, Admin) in the empty state: **yes**.
5. Creator auto-watch by default: **yes**.
6. Office Calendar without a connected calendar shows Harvest sources, including due tasks: **yes**.

### Decision record (4 Dec 2026)

Answers given by the founder in this session's decision form, recorded verbatim:
- "Tasks in depth: approve these 5 NEW kit items? …" → "Approve all 5 (Recommended)".
- "Subtasks: which list block?" → "list-block26 (Recommended)".
- "Tasks open choices (tick all you agree with):" → ticked "Keep campaign tasks separate", "Creator watches by default", "Starter projects"; not ticked "Tasks stay under CRM access".
- "Two more Tasks choices:" → ticked "Task lists on events etc.", "Calendar shows tasks without email".

## 15. PR split

Each PR is small, reviewed by a separate fresh session, and needs the founder's go-ahead to merge. T2 and T3 start only after the kit list is approved and #418 / #422 have landed or been rebased on.

| PR | Scope | Migration | Main files | Tests |
| --- | --- | --- | --- | --- |
| **T1a** Server: projects, statuses, board, subtasks, repeat | `task_projects`, status `in_progress`, `project_id`, `board_position`, `repeat`, `series_id`, subtasks; list/board/calendar reads; move; projects API; repeat roll-forward | `0193` (candidate) | `schema.ts`, `src/server/crm-tasks.ts`, new `src/server/task-projects.ts`, `src/lib/crm-tasks.ts`, `src/lib/access-areas.ts`, `src/lib/permissions.ts`, `src/server/feature-access.ts`, routes | Unit (repeat dates incl. month ends and time zones, status rules, limits), crm→office grant mapping tests (no access gained or lost), CRM link label hiding, migrations + RLS tests, API tests |
| **T1b** Server: assignment and watchers | assignees (copy from `assignee_user_id`), role assignment, definer functions, watchers, `task_updated`, readers moved off `assignee_user_id` | `0194` (candidate) | as T1a plus `crm-reports.ts`, `dashboard-data.ts`, `home-overview.ts`, `ai/crm-tools.ts`, `ai/page-context.ts` | RLS (self-watch, role members, cascade on member removal), notification fan-out and dedupe, "assigned to me" via role |
| **T2a** Screens: list, toolbar, editor | phone header and one-row toolbar, filter sheet, list rows, `TaskEditor` (phone full screen, desktop sheet) with subtasks, repeat, assignees / role, watchers; shell rule for the floating + | none | `src/components/crm/tasks/*`, `src/components/phone-nav/*`, messages | Component tests, browser tests at 390 and 1280 px, light and dark, axe |
| **T2b** Screens: projects, board, project calendar | projects page and phone grid, board views (all tasks and per project), calendar view | none | new `src/components/crm/tasks/task-board.tsx`, `task-calendar.tsx`, `projects-*.tsx` | Board drag and keyboard moves, browser tests, axe |
| **T3** Calendar and links | link columns and pickers, Office Calendar Tasks source, calendar without a connection | `0195` (candidate) | `crm-tasks.ts`, `calendar-workspace.tsx`, `calendar.tsx`, `task-editor` | Link permission tests, overlay range reads, browser tests |
| T3b | reverse Tasks panels on events, campaigns, communities, courses | none | module pages, `RelatedTasks` | browser tests |

Acceptance for every PR: no change to campaign boards' data; tasks never leave the ministry; no outbound message; provenance recorded for each kit item used (`src/lib/ui-provenance.ts`, `docs/ui-sources.md`) with the approval date; responsive and light/dark screenshots in the PR.
