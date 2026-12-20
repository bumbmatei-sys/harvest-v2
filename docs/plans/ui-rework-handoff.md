# UI rework: state and handoff (updated 20 Dec 2026, 13:05 UTC)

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
- Migrations: the next free number follows the last journal entry on `ui-rework` (0263 at the time of writing; new work starts at 0264). Announce a number before pushing it. Never renumber merged migrations. Run the Neon migration check by hand for PRs with migrations (`ci.yml` dispatch from main with `pr_number` and `expected_sha`).

## Merged into `ui-rework`
| PR | What |
|---|---|
| #631 | First-run onboarding (Personal and Ministry), matching the mockup |
| #635 | Compact nav PRD and model (`resolveCompactPhone`, page map, coverage test) |
| #636 | Settings backend (migrations 0259–0262): country, remove member/leave, photo (client WebP plus a strict server parser), change email |
| #637 | Dock, in-dock app grid, favorites store (migration 0263: `home_layouts.favorites/collapsed_groups`, `user_profiles.personal_*`) |
| #639 | New Home, ministry and personal (quick cards, collapsible groups, Customize Home) |
| #641 | Phone header, switcher sheet, account sheet, Inbox unread dot (client fetch `/home/unread`) |
| #642 | Settings, Personal: Profile, Account, Appearance, Language and region, search |
| #644 | Settings, Ministry profile: details, public identity, branding, locations |

## Open PRs (in review or being fixed)
| PR | Branch | State |
|---|---|---|
| #643 | `claude/r1c-create-search` | R1 C: universal Create sheet (shadcn Command), global search, shared PhoneSheet restyle (60% dim plus blur), old nav removed. Last fixes: no default row highlight, "Search <page>…". Then side-by-side, then both reviews |
| #646 | `settings-rework-p4` | Settings: Members and access. All review fixes are in at cb68ef22; both reviewers are re-checking |
| #645 | `claude/ui-r4-people` | R4 People. Side-by-side fixes are in; needs the gate re-run, then both reviews |
| #647 | `claude/ui-r4-inbox` (stacked on #645) | R4 Inbox. The Harvest chip must show community chats/DMs in the same list. Retarget to ui-rework after #645 merges |
| #648 | `claude/ui-r4-tasks` (stacked on #647) | R4 Tasks. Retarget after #647 merges |

`ui-rework` must not merge to `main` before #643, because #643 removes duplicate + buttons and dead swipe code.

## Still to do (in order)
1. Finish the open PRs above.
2. Shell follow-up: the page picker portals into the list's `data-phone-picker-slot`, under the search.
3. R4 tool screens, the remaining groups: Finance, Projects, then the generic list tools (Calendar, Giving, Social, Newsletter, Forms, Communities, Courses, Store, Events, Docs, Files, Website, Reports). Each uses one pattern: header with title ▾, search plus •••, chips, list, dock.
4. Settings phase 2 (Notifications, Privacy and security, My ministries, Integrations, Help) and phase 3 (Preferences, Applications, Connections, Plan and usage, Data and security).
5. R5 personal app: Discover, Connect, Bible, Library, Learning, Notes, Events.
6. The missing screens from `missing-screens-reference.html`. They need backend work (new tables from migration 0264):
   - Personal: Saved, Prayer, Serving, Churches, Calendar, Connect.
   - Quick create: Record gift, Note, New message, Follow-up, Reminder, Invite someone, QR code. Wire each into the + sheet.
   - Settings: Push notifications, Delete ministry, Applications.
7. Final: a full side-by-side set, green CI on `ui-rework`, then ask the founder to approve merging `ui-rework` into `main`.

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
