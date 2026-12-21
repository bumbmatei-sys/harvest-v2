# UI rework: state and handoff (updated 21 Dec 2026, 05:30 UTC)

This file lets any agent take over the phone UI rework without the original session. Keep it current: update it when a PR merges or a decision is made.

## What this is
The founder approved a new phone navigation and layout on 19 Dec 2026. All of it is built on the integration branch **`ui-rework`**. `ui-rework` merges into `main` **only with the founder's explicit approval**, once the whole app is rebuilt. Bug fixes and non-UI work go to `main`, and `main` is merged into `ui-rework` regularly. Merges are plain merges; there are no force pushes.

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
- Up to 3 builders coding at once. Each PR needs both reviewers' MERGE-OK at the exact head (senior + UI) and green CI. The orchestrator also runs a 390px side-by-side against the mockup before review.
- Requirements in every PR: 44px tap targets, no text under 12px (`tests/unit/min-text-size.test.ts`), axe in light and dark, no sideways scroll, mapped specs that keep their protective checks, and synthetic data only.
- Migrations: the next free number follows the last journal entry on `ui-rework` (0265 on 21 Dec; 0266 is #675, 0267 reserved). Announce a number before pushing it. Never renumber merged migrations. Run the Neon migration check by hand for PRs with migrations (`ci.yml` dispatch from main with `pr_number` and `expected_sha`).

## Merged into `ui-rework` (as of 21 Dec 2026, 05:30 UTC; head `e24a8b0a`)
- **Shell and Home:** #631 onboarding, #635 nav PRD, #637 dock and app grid, #639 Home, #641 header and sheets, #643 Create sheet and search (old nav removed), #657, #661 and #662 search and page-sheet follow-ups.
- **Settings:** #636 backend (0259–0262); phase 1: #642, #644, #646; phase 2: #652 Notifications, #655 Privacy, #658 My ministries, #659 Calendar sync, #660 Help; phase 3: #664 Plan and usage, #672 Applications.
- **R4 tool screens:** #645 People.
- **R5 personal app:** #670 shell parity, #671 Prayer (0264), #673 Events, #674 Churches (0265), #677 Notes, #678 Learning.
- **Test flake fixes:** #656, #668, #680, #681, #682, #683.

Migrations on `ui-rework` now end at **0265**. 0266 is #675 (personal_reminders). 0267 is reserved for personal_pins (R1 builder, local branch `claude/r5-pins`), 0268 tentatively for community member counts.

## Open PRs and exact next action
Merge rule: both reviewers' MERGE-OK at the exact head, and all 15 Actions checks success. Tests-only PRs need the senior's OK only. Migration PRs also need a Neon run: dispatch `ci.yml` on `main` with `inputs[pr_number]` and `inputs[expected_sha]`. Check the job log shows "Applying drizzle/ from PR #N at <sha>" and "Drizzle migrations applied successfully". Before merging, mark the PR ready (`POST pulls/N/ccr/ready_for_review`), then `PUT pulls/N/merge -f sha=<head> -f merge_method=merge`.

| PR | Head | State / next action |
|---|---|---|
| #663 Quick create A (Record gift, Follow-up, Reminder) | aa402eed | Senior OK at this head. Needs the UI reviewer's re-OK and 15 green. Then retarget #665 to ui-rework and merge it forward, then #666 the same way. Both need CI and re-OKs |
| #667 Settings: Connections | 508dada8 | Senior OK at this head. Needs the UI re-OK and 15 green |
| #669 Settings: Data and security | d9441133 | Senior OK at this head. Needs the UI re-OK and 15 green |
| #679 Library | 4a4ff509 | Senior OK and 15 green. Needs only the UI reviewer's verdict |
| #675 Personal calendar (0266) | b75dd48f | UI-OK'd at e9222cde, before the merge-forward. A Neon run was dispatched on main at b75dd48f. Needs Neon verified, 15 green and both re-OKs |
| #647 R4 Inbox | f7a521fa | Merged forward with the flake fixes. Needs 15 green and both re-OKs. Then retarget the stack one at a time: #648 Tasks, #650 Finance, #651 Projects, #654 Tools A. The senior OK'd #651's content. #654 has an ads-manager contrast flake that doesn't reproduce |
| #676 R5-4 Connect | f2cece77 | Stacked on #647. Retarget after #647 merges |

**Push freeze:** builders push only fixes a reviewer requested, or merge-forwards the orchestrator authorises. Each push cancels the running CI. A rerun reuses the old merge ref, so a fix on the base needs a merge-forward push, not a rerun.

## Still to do after the queue
1. **R1 builder:** 0267 personal_pins plus the Favorites chip and Saved screen (local on `claude/r5-pins`), then 0268 community member counts with a count-only unread read. Then the shell PR that links Prayer, Churches, Calendar and Connect into the app grid and dock, and adds a "My communities" app. Then R5-9, the personal Create.
2. **R4 builder:** #647 nits; the #663 account-load error; `canMessage` should reuse `messageCommunities`; for #651, use the ministry time zone and drop ended campaigns from All. Then the remaining generic list tools: Calendar, Giving, Social, Newsletter, Forms, Communities, Store, Events, Docs, Website, Reports.
3. **Settings builder:** the referral-liaisons provenance wording nit, and the Settings phase 3 remainder (Preferences).
4. **Helper:** the NoteEntry app fix (local e8e98a1d) and a static fallback `<title>` in the root layout.
5. **Final:** a full 390px side-by-side against the mockups in light and dark, green CI on `ui-rework`, then ask the founder to approve merging `ui-rework` into `main`.

## Sessions (claude.ai/code)
Orchestrator: session_01MsvLrjVXawnX4t6eEZs7Fw. Senior reviewer: session_01MsvLrnWdPo7CCbXsQiAF3c. UI reviewer: session_01MsvLriiUgFWT7bUkvbyHE8. Builders: R1/personal session_01MsvLrmhXhnHeaS6y4hTrL9; R4 and quick create session_01MsvLriMbZwaq3DwSQJUNqj; Settings session_01MsvLrjNwCYJxNcPfC5bzmG; helper for test flakes session_01MsvLrjYKGQBnKprJahTf79. The writer is never the reviewer.

## Questions for the founder (not yet asked as a form)
- Serving: where the data comes from.
- Push notifications and Delete ministry are blocked on backend work: build them now or hide them?
- Churches: show distance and language? These are omitted for now, because the directory has no such data.
- Provide a Cloudflare read-only token and enable Web Analytics.
- Rotate the staging database password.

## Decisions taken with a default, awaiting founder confirmation
- Profile photo: resized in the browser to a 256px WebP, validated strictly on the server (container only), stored on `user_profiles`. No paid image service. A WASM re-encode is deferred (Worker startup budget).
- Signed-out `/` opens `/welcome`. Returning users use "I already have an account".
- The earlier phone menu (flag off) is retired on `ui-rework`.
- Global search covers people, organizations, tasks, docs and files. Other modules appear as apps only.
- Dark avatar initials use the mockup's colours (3.3:1 at the light end, aria-hidden).
- People rows keep the star (4 Dec decision) instead of the mockup's chevron.
- Missing data: Discover has no Church listing type; the Bible text has only John 1 and Psalm 23.
- Operations: rotate the staging database password (it appeared in tool output once).

## Founder-only actions
- Approve merging `ui-rework` into `main`.
- Provide a valid read-only Cloudflare API token and enable Web Analytics for staging. U01-10 needs both to measure real-device speed.
