# UI rework: state and handoff (updated 22 Dec 2026, 06:00 UTC)

This file lets any agent take over the phone UI rework without the original session. Keep it current: update it when a PR merges or a decision is made.

## What this is
The founder approved a new phone navigation and layout on 19 Dec 2026. All of it is built on the integration branch **`ui-rework`**. `ui-rework` does **not** merge into `main` until the whole rework is done and the founder approves it (confirmed 21 Dec). Bug fixes and non-UI work go to `main`, and `main` is merged into `ui-rework` regularly. Merges are plain merges; there are no force pushes.

## Layout references (founder mockups; the layout wins over any PRD)
- `docs/design/reference/navigation/nav-reference.html`: the shell (dock, app grid, header, sheets), Home, and the tool-screen pattern.
- `docs/design/reference/navigation/missing-screens-reference.html`: the 16 screens that did not exist yet (see "Still to do").
- `docs/design/reference/settings/settings-reference.html`: the full Settings content, grouped under 7 Ministry and 8 Personal sections.
- `docs/design/reference/onboarding/onboarding-reference.html`: first-run onboarding (done).
- `docs/prd/mobile-compact-navigation.md`: the compact navigation model and its rules. Where it differs from the mockup, the mockup wins.

## Rules (founder)
- "Use everything as in the layout. No exception." The bar is 1:1 with the mockup at 390px, in dark and light, using theme tokens only. Demo scaffolding never ships (preview codes, "simulated", local-only saves).
- From 20 Dec, every **new** visual piece is composed from shadcn: `src/components/ui` primitives, shadcn registry blocks, or `@shadcnuikit` kit items. Nothing hand-rolled. Each PR lists the shadcn source of each piece in `docs/ui-sources.md` and `src/lib/ui-provenance.ts`. Work merged before this rule stays as it is.
- Reuse existing screens and data. Most tool screens already exist; R4 restyles their list/landing level and keeps the detail screens, data and permissions.
- Only real data and permissions. Show only settings that work; hide the ones whose feature doesn't exist yet. Access levels are View/Manage only.
- **8 builders coding at once** (founder, 22 Dec; was 2). Areas and steps: `docs/plans/ui-rework-session-brief.md`. Each PR needs both reviewers' MERGE-OK at the exact head (senior + UI) and green CI. The orchestrator also runs a 390px side-by-side against the mockup before review.
- PRs into `ui-rework` stay draft while they are built and reviewed (quick checks only). The orchestrator marks one ready when both reviewers approve its head; the full suite then runs. Nothing in GitHub enforces this on `ui-rework`: merge only when all 15 jobs of the newest run on that exact head succeeded, none skipped (list in `docs/setup/ci-final-review.md`).
- Requirements in every PR: 44px tap targets, no text under 12px (`tests/unit/min-text-size.test.ts`), axe in light and dark, no sideways scroll, mapped specs that keep their protective checks, and synthetic data only.
- Migrations: the next free number follows the last journal entry on `ui-rework`. Announce a number before pushing it. Never renumber merged migrations. Run the Neon migration check by hand for PRs with migrations (`ci.yml` dispatch from main with `pr_number` and `expected_sha`).

## Founder decisions (locked 21 Dec 2026)
- **Push notifications** and **Delete ministry** stay hidden on `ui-rework` (Settings shows only what works).
- **Serving** reuses the existing volunteer roster and shift assignments; no new serving data.
- **Churches** omits distance and language (the directory has no such data).
- Every default below ("Confirmed defaults") is confirmed.
- 8 builders in parallel (22 Dec; replaces 2 at a time).
- `ui-rework` does **not** merge to `main` until the whole rework is done and the founder approves.

## Confirmed defaults
- Profile photo: resized in the browser to a 256px WebP, validated strictly on the server (container only), stored on `user_profiles`. No paid image service. A WASM re-encode is deferred (Worker startup budget).
- Signed-out `/` opens `/welcome`. Returning users use "I already have an account".
- The earlier phone menu (flag off) is retired on `ui-rework`.
- Global search covers people, organizations, tasks, docs and files. Other modules appear as apps only.
- Dark avatar initials use the mockup's colours (3.3:1 at the light end, aria-hidden).
- People rows keep the star (4 Dec decision) instead of the mockup's chevron.
- Missing data: Discover has no Church listing type; the Bible text has only John 1 and Psalm 23.

## State (22 Dec 2026, 06:00 UTC; `ui-rework` head `456f7381`)
The first build of every planned screen except Serving and the personal Create is merged, and no UI PR was open at this point. Migrations end at **0268**; the next free number is **0269**.
- **Shell, Home, onboarding:** #631, #635, #637, #639, #641, #643, #657, #661, #662; personal grid links #697.
- **Settings:** #636, #642, #644, #646, #652, #655, #658, #659, #660, #664, #667, #669, #672, #694 (Preferences).
- **Ministry tools:** #645 People, #647 Inbox, #648 Tasks, #650 Finance, #651 Projects, #654 Courses and Files, #692 Events, #698 Newsletter, #699 Forms, #700 Store, #701 Communities, #702 Docs, #703 Calendar, #704 Giving, #705 Website, #706 Social, #707 Reports.
- **Quick create:** #663, #665, #666.
- **Personal app:** #670, #671, #673 to #679, #685 and #693 (Saved and pins, 0267), #695 (0268 member counts). Server only, not used by a screen yet or to be checked: #686 Serving, #690 Activity, #691 home counts, #696 calendar feed.
- **Tests and server follow-ups:** #656, #668, #680 to #683, #687, #688.

## Still to do
1. Match every screen 1:1 with the mockups, by area (see the brief). The screens merged on 21 Dec had green CI, but their PRs give no evidence of a side-by-side against the mockup.
2. Build what is missing: the Serving screen, the personal Create, home counts on the personal Home.
3. Fix the findings of the 22 Dec review of `6a8c3c33..456f7381` (area in brackets):
   - Must-fix [8, migration 0269]: parallel joins through an invite link deadlock (0268 trigger); member counts of 1 to 4 leak through `listCommunities` and `getCommunity`.
   - [2] Empty phone header title on Connect, Calendar, Churches and Prayer; the Serving link opens a page members cannot open; Home counts use the UTC day; the Saved tile uses the Discover gate; activity titles are hard-coded English.
   - [3] No screen can create a pin; a failed unpin restores an old list.
   - [4] Projects paging drops the Completed filter; archived projects show status controls; `canMessage` in `personal-connect.ts` duplicates `messageCommunities`; Completed uses the UTC date and ended campaigns show under All.
   - [1] Quick note can create a second doc on retry; the Reminder sheet's Save stays disabled without a message when the account fails to load.
4. Static fallback `<title>`, the NoteEntry fix, desktop regressions.
5. Final side-by-side of the whole app, green CI on `ui-rework`, then ask the founder to approve merging into `main`.

Merge steps, the Neon check for migration PRs and the push rules: mark ready (`POST pulls/N/ccr/ready_for_review`), then `PUT pulls/N/merge -f sha=<head> -f merge_method=merge`. For a migration, dispatch `ci.yml` on `main` with `inputs[pr_number]` and `inputs[expected_sha]` and read the job log. A rerun reuses the old merge ref; a base fix needs a merge-forward push.

## Founder-only actions
- Rotate the staging database password (it appeared in tool output once).
- Create a fresh read-only Cloudflare API token and enable Web Analytics for staging. U01-10 needs both to measure real-device speed.
- Approve merging `ui-rework` into `main`, once the whole rework is done.
