# Tasks in depth: kit item approval list

Planning document, 4 Dec 2026. Documentation only: **nothing is built, installed or copied**, and no kit source or registry JSON is in this repository. Approval gate for the screens of [`docs/superpowers/specs/2026-12-04-tasks-in-depth-design.md`](../superpowers/specs/2026-12-04-tasks-in-depth-design.md) (PRs T2a, T2b, T3), following [`shadcnuikit-adoption.md`](shadcnuikit-adoption.md) section 2.

**Method.** Registry index `https://shadcnuikit.com/r/registry.json` read on 4 Dec 2026 (1,945 items) into a scratch directory, searched for task, kanban, project, todo, checklist, calendar, assignee, avatar, combobox and select items. The free candidates and these premium items were downloaded and read: `list-block22`, `list-block27`, `list-block28`, `kanban-board2`, `kanban-board5`, `kanban-board6`, `todo-app2`, `todo-app5`, `event-calendar1`, `event-calendar4`, `dashboard-modal3`, `dashboard-modal17`, `dashboard-modal18`, `form-layout18`. Already approved items were checked in `src/lib/ui-provenance.ts` and `docs/ui-sources.md`. Preview links: block = category page + `#` + category + number (anchors opened and confirmed on the kanban-board, todo-app, list, event-calendar and modal-dialogs pages); component pages have no per-item anchor, so the link is the page and the item is named.

Rule for every row: layout follows the founder's prototype (`harvest-mobile` `office.js` tasks, `b0e3015`) and the Eden references (`37-board-view-options`, `39-board-grid`); style is Studio Admin through Harvest's shared components; kit code is converted (messages catalogue, semantic tokens, 44px phone targets, no sample data, no remote images, no vendor names) and named in the PR and the provenance record.

**Status key:** *Approved* = already approved by the founder for an earlier feature and reused here (no new decision needed, listed so you see it). *Approved 4 Dec* = new for Tasks, approved by the founder on 4 Dec 2026.

## 1. Tasks list (phone and desktop)

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `todo-app6` (premium) | https://shadcnuikit.com/blocks/application-ui/todo-app#todo-app-6 | Approved 16 Nov | Row layout already used by today's task rows; kept | `todo-app2`, `todo-app1` | `TaskRows`, `StatusTracker` |
| `list-block28` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-28 | Approved 1 Dec | Row details: due date highlighted for today, project tag badge, search field over the list | `list-block27` (subtask progress per task), `task-card1` (free) | `TaskRows`, `InputGroup` search |
| `avatar20` (free) | https://shadcnuikit.com/components/avatar (item 20) | **Approved 4 Dec** | Several assignees on a row or card: overlapping initials with "+N" | `avatar9`, `avatar8` (free) | `UserAvatar`, `Avatar` |
| `indicator1` (free) | https://shadcnuikit.com/components/indicator | Approved 3 Dec | Dot on the round filter button when a filter is on | none needed | `PhoneRoundButton` |
| `sheet6` (free) | https://shadcnuikit.com/components/sheet (item 6) | Approved 1 Dec | Phone filter sheet: Layout, Project, Assigned, Sort | `drawer1` | `Sheet`, existing task filter sheet |

Not a kit item: the Today / Upcoming / All / Completed chips stay on the shared `ChipRow`; the round filter and + buttons stay on `PhoneRoundButton`; the section pill showing "Tasks" stays on `tabs7` (approved 1 Dec).

## 2. Project list

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `list-block22` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-22 | Approved 1 Dec | Desktop project cards: colour dot, name, open and done counts with a progress bar, assignee avatars; phone grid tiles follow Eden 39 with the same data | `list-block23` (master-detail project list), `list-block21` (project table) | `Card`, `Progress`, `EmptyState` |
| `dashboard-modal18` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs#modal-dialogs-18 | **Approved 4 Dec** | New project dialog: name and colour only (layout reference; its form library is not used) | `form-layout9` (client project form), `form-layout11` (create space card, approved) | `Dialog`, `Field`, `Input` |

## 3. Project board

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `kanban-board3` (premium) | https://shadcnuikit.com/blocks/application-ui/kanban-board#kanban-board-3 | Approved 26 Nov | The board for all tasks and for each project: To do, In progress, Done; drag, card menu, per-column add, keyboard moves | `kanban-board2` (Board, List and Table tabs, progress ring on cards), `kanban-board5` (Board, Table and Timeline tabs, assignee picker on cards) | **`KanbanBoard`** (already derived from this item; no second board) |
| `tabs7` (free) | https://shadcnuikit.com/components/tabs (item 7) | Approved 1 Dec | Desktop view switch List / Board / Calendar; on phones the switch sits in the filter sheet (Eden 37 "Layout") | `kanban-board2`'s view tabs | `Tabs`, `ToggleGroup` |

## 4. Project calendar view

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `event-calendar4` (premium) | https://shadcnuikit.com/blocks/application-ui/event-calendar#event-calendar-4 | Approved 3 Dec | Phone: month grid with coloured day markers and the chosen day's tasks listed under it | `event-calendar1` (month, week, day and agenda), `event-calendar2` (month with calendar checkboxes) | **`MonthCalendar`**, `AgendaView` (desktop) |

The Office Calendar's Tasks source (T3) uses the existing source chips and switch of the social overlay; no new item.

## 5. Task editor (full screen on phone, side sheet on desktop)

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `todo-app6` (premium) | https://shadcnuikit.com/blocks/application-ui/todo-app#todo-app-6 | Approved 16 Nov | Desktop right-side task sheet with the To do / In progress / Done tracker on top | `todo-app2` (create and review drawers), `kanban-board5` (task dialog) | `Sheet`, `StatusTracker`, `StickySaveBar` |
| `form-layout18` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/form-layouts#form-layouts-18 | **Approved 4 Dec** | Field layout of the editor: title, due date with optional time, people chips, description, select rows (layout reference; its form library is not used) | `form-layout19` (approved 1 Dec), `form-layout8` (approved) | `Field`, `Input`, `Textarea`, `NativeSelect`, `PhoneBackButton` and the full-screen pattern of the phone event form |
| `list-block26` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-26 | Approved 27 Nov | Subtasks: checklist with an add field, drag handles to reorder, remove, completed items | `list-block27` (collapsible subtasks with done count and progress), `kanban-board6` (checklist groups) | `Checkbox`, `@dnd-kit/sortable` (already approved) |
| `date-picker-example1` (tier to reconcile: provenance says premium, catalog map says free) | https://shadcnuikit.com/examples/date-picker/use-cases | Approved 3 Dec | Due date picker with Today, Tomorrow, Next week presets | `date-picker1` | `Calendar`, `Popover` |
| `dashboard-modal3` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs#modal-dialogs-3 | **Approved 4 Dec** | Assignees and watchers picker: searchable member list with check marks and the chosen people as an avatar group (full screen on phones) | `combobox3` (free, multi-select with badges), `dashboard-modal17` (member list with roles) | `Command`, `Popover`, `UserAvatar` |

Repeat (None, Daily, Weekly, Monthly) has no kit item: it uses the existing `NativeSelect` (alternative: `select2`, free).

## 6. Role picker

| Kit item | Preview | Status | Used for in Harvest | Alternatives | Harvest component reused |
| --- | --- | --- | --- | --- | --- |
| `combobox4` (free) | https://shadcnuikit.com/components/combobox (item 4) | **Approved 4 Dec** | "Role" tab of Assigned to: grouped options, "Ministry roles" (Admins, Members) and "Volunteer teams" | `select8` (free, grouped select), `combobox3` (free) | **`SearchableSelect`** (from approved `select14`), extended with option groups |
| `list-block16` (premium) | https://shadcnuikit.com/blocks/dashboard-ui/list#list-16 | Approved 3 Dec | Small "who is in this role" preview under the chosen role (names only) | `dashboard-modal17` | `Item` rows as in Home "Recently opened" |

## Summary

- **New items approved 4 Dec (5):** `avatar20` (free), `combobox4` (free), `dashboard-modal3` (premium), `dashboard-modal18` (premium, layout reference), `form-layout18` (premium, layout reference).
  Optional instead of an approved item: `list-block27` (premium) for subtasks if you prefer its progress bar to `list-block26`.
- **Approved items reused (11):** `todo-app6`, `list-block28`, `list-block22`, `kanban-board3`, `tabs7`, `sheet6`, `indicator1`, `event-calendar4`, `list-block26`, `date-picker-example1`, `list-block16`.
- **No new packages.** `form-layout18` (React Hook Form, zod 3) and `dashboard-modal18` (another form library) are layout references only; Harvest's own forms are used.

## Approval

**Approved by the founder on 4 Dec 2026** (decision form): all 5 new items (`avatar20`, `combobox4`, `dashboard-modal3`, `dashboard-modal18`, `form-layout18`). Subtasks keep the approved `list-block26`; `list-block27` was not chosen. Record the approval in `kitApprovals` (`src/lib/ui-provenance.ts`) in the first PR that uses an item; each copied file gets a `kitProvenance` row and the provenance header.
