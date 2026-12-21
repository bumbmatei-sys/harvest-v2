# UI rework: state and handoff (updated 21 Dec 2026, 10:30 UTC)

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
- **2 builders coding at once** (founder, 21 Dec; was 3). The Settings builder waits until one of the other two finishes. Each PR needs both reviewers' MERGE-OK at the exact head (senior + UI) and green CI. The orchestrator also runs a 390px side-by-side against the mockup before review.
- Requirements in every PR: 44px tap targets, no text under 12px (`tests/unit/min-text-size.test.ts`), axe in light and dark, no sideways scroll, mapped specs that keep their protective checks, and synthetic data only.
- Migrations: the next free number follows the last journal entry on `ui-rework`. Announce a number before pushing it. Never renumber merged migrations. Run the Neon migration check by hand for PRs with migrations (`ci.yml` dispatch from main with `pr_number` and `expected_sha`).

## Founder decisions (locked 21 Dec 2026)
- **Push notifications** and **Delete ministry** stay hidden on `ui-rework` (Settings shows only what works).
- **Serving** reuses the existing volunteer roster and shift assignments; no new serving data.
- **Churches** omits distance and language (the directory has no such data).
- Every default below ("Confirmed defaults") is confirmed.
- **2 builders at a time**; Settings waits until one finishes.
- `ui-rework` does **not** merge to `main` until the whole rework is done and the founder approves.

## Confirmed defaults
- Profile photo: resized in the browser to a 256px WebP, validated strictly on the server (container only), stored on `user_profiles`. No paid image service. A WASM re-encode is deferred (Worker startup budget).
- Signed-out `/` opens `/welcome`. Returning users use "I already have an account".
- The earlier phone menu (flag off) is retired on `ui-rework`.
- Global search covers people, organizations, tasks, docs and files. Other modules appear as apps only.
- Dark avatar initials use the mockup's colours (3.3:1 at the light end, aria-hidden).
- People rows keep the star (4 Dec decision) instead of the mockup's chevron.
- Missing data: Discover has no Church listing type; the Bible text has only John 1 and Psalm 23.

## Merged into `ui-rework` (as of 21 Dec 2026, 09:27 UTC; head `b31f29a5`)
- **Shell and Home:** #631 onboarding, #635 nav PRD, #637 dock and app grid (0263), #639 Home, #641 header and sheets, #643 Create sheet and search (old nav removed), #657, #661 and #662 search and page-sheet follow-ups.
- **Settings:** #636 backend (0259–0262); phase 1: #642, #644, #646; phase 2: #652 Notifications, #655 Privacy, #658 My ministries, #659 Calendar sync, #660 Help; phase 3: #664 Plan and usage, #667 Connections, #669 Data and security, #672 Applications.
- **R4 tool screens:** #645 People, #647 Inbox, #648 Tasks, #650 Finance, #651 Projects.
- **Quick create:** #663 A (Record gift, Follow-up, Reminder), #665 B (Invite someone, Note, QR code), #666 C (New message).
- **R5 personal app:** #670 shell parity, #671 Prayer (0264), #673 Events, #674 Churches (0265), #675 Personal calendar (0266 personal_reminders), #676 Connect, #677 Notes, #678 Learning, #679 Library.
- **Test flake fixes:** #656, #668, #680, #681, #682, #683.

Migrations on `ui-rework` end at **0266**. **0267** is owned by #685 (personal_pins). **0268** is planned for community member counts with a count-only unread read; the server helper for that read is in #687 (no migration).

## Open PRs (checked 21 Dec 2026, 10:30 UTC)
Merge rule: both reviewers' MERGE-OK at the exact head, and all Actions checks success. Tests-only PRs need the senior's OK only. Migration PRs also need a Neon run: dispatch `ci.yml` on `main` with `inputs[pr_number]` and `inputs[expected_sha]`, and check the job log shows "Applying drizzle/ from PR #N at <sha>" and "Drizzle migrations applied successfully". Before merging, mark the PR ready (`POST pulls/N/ccr/ready_for_review`), then `PUT pulls/N/merge -f sha=<head> -f merge_method=merge`.

| PR | Head | State / next action |
|---|---|---|
| #654 R4 Tools A (Courses, Files) and shell audit | c9ee09ca | Draft. CI running at this head. Needs green CI and both reviewers' OK. The ads-manager contrast flake seen earlier did not reproduce |
| #685 Personal pins (0267) | ba2dcb9b | Draft. CI green (15 success). Needs the Neon run and both reviewers' OK |
| #686 Personal Serving across ministries | 70ce744f | Draft, owned by its builder. Reads the existing volunteer roster and shifts (founder decision) |
| #687 Server follow-ups | cc862d52 | Draft. Archived campaigns open from the Completed tab for readers; count-only Harvest inbox unread helper. Needs the senior's OK |
| #688 e2e flake fixes | c04929b4 | Draft, tests only. Pins the quick page change in `phone-feel.spec.ts` and the dashboard month in `home-dashboard-charts.spec.ts`. Needs green CI and the senior's OK |
| #684 Handoff draft (05:30 UTC) | f3e1c17a | Superseded by this file's update; close it once this lands |

**Push freeze:** builders push only fixes a reviewer requested, or merge-forwards the orchestrator authorises. Each push cancels the running CI. A rerun reuses the old merge ref, so a fix on the base needs a merge-forward push, not a rerun.

## Still to do
1. **R1 builder:** land #685 (0267 personal_pins, Favorites chip and Saved screen), then 0268 community member counts using the count-only unread read from #687. Then the shell PR that links Prayer, Churches, Calendar, Serving and Connect into the app grid and dock, and adds a "My communities" app. Then R5-9, the personal Create.
2. **R4 builder:** #654 Tools A; the remaining generic list tools: Calendar, Giving, Social, Newsletter, Forms, Communities, Store, Events, Docs, Website, Reports. Open nits: the #663 account-load error; `canMessage` should reuse `messageCommunities`; for Projects, use the ministry time zone and drop ended campaigns from All.
3. **Settings builder (waits for a free slot):** the Settings phase 3 remainder (Preferences) and the referral-liaisons provenance wording nit. Push notifications and Delete ministry stay hidden.
4. **Helper:** the NoteEntry app fix and a static fallback `<title>` in the root layout.
5. **Final:** a full 390px side-by-side against the mockups in light and dark, green CI on `ui-rework`, then ask the founder to approve merging `ui-rework` into `main`.

## Team structure
One orchestrator (Chief of Staff), at most 2 builders coding at once out of three tracks (R1 and personal app; R4 tool screens and quick create; Settings, which waits for a free slot), one helper for test-flake fixes, and two independent reviewers (senior: code, security and migrations; UI: layout against the mockup, accessibility, shadcn). The writer is never the reviewer.

## Founder-only actions
- Rotate the staging database password (it appeared in tool output once).
- Create a fresh read-only Cloudflare API token and enable Web Analytics for staging. U01-10 needs both to measure real-device speed.
- Approve merging `ui-rework` into `main`, once the whole rework is done.
