# UI rework: brief for every builder and reviewer (22 Dec 2026)

The first build of every planned phone screen except Serving and the personal Create is merged into `ui-rework`. This round makes the whole app match the founder's mockups 1:1 and fills the last missing pieces. Read `CLAUDE.md`, `AGENTS.md` and `docs/plans/ui-rework-handoff.md` too.

## Founder decisions, 22 Dec
- 8 builders in parallel (replaces the 2-builder limit), 2 independent reviewers. The build, review and merge loop into `ui-rework` keeps running.
- The founder gets screenshots of every new or visibly changed screen.
- Unchanged: `ui-rework` merges into `main` only with the founder's explicit approval. No deployment, production migration or activation.

## Areas (one builder each; stay inside your files)
| # | Area |
|---|---|
| 1 | Shell and ministry Home: dock, app grid, header, switcher and account sheets, Create sheet, Search, quick-create sheets (gift, follow-up, reminder, invite, note, QR, message) |
| 2 | Personal core: Home (wire the counts from #691), Discover, Connect, Activity, personal Create (missing), Serving screen (missing; the API from #686 exists, the grid tile is disabled) |
| 3 | Personal tools: Saved, Prayer, Churches, Calendar (keep its current source, `/api/account/calendar`), Events, Notes, Learning, Library, Bible entry, My communities |
| 4 | Ministry work: People, Inbox, Tasks, Projects |
| 5 | Ministry money and time: Finance, Giving, Reports, Calendar, Events |
| 6 | Ministry content: Social, Newsletter, Forms, Website, Communities, Courses, Store, Docs, Files |
| 7 | Settings (Ministry and Personal, every nested screen) and onboarding |
| 8 | Whole-app quality: static fallback `<title>` in the root layout, the NoteEntry fix, desktop (1280px) regressions caused by the phone rework, loading/empty/error states, flaky tests |

## Builder steps
1. Branch from the latest `ui-rework`: `claude/match-<area>-<topic>`.
2. Render the mockup and the running app at 390x844 with the same content state, dark and light. Compare them element by element: order, copy, spacing, type size and weight, radius, icon, tile colour, header, chips, sheets, empty states. Write the difference list first.
3. Fix the differences. The mockup wins over the PRD; real data and permissions win over the mockup's demo content. A control with no working feature is hidden. Never add fake data, "simulated" text or a dead button.
4. New visual pieces come only from `src/components/ui`, shadcn registry blocks or `@shadcnuikit` items. Record each one in `docs/ui-sources.md` and `src/lib/ui-provenance.ts`.
5. Write screenshots to `audit-shots/` from an e2e spec (390px, dark and light), named `<screen>-390-<theme>.png`. CI uploads them as the `screen-shots-*` artifact. Never commit them.
6. Before the push, run locally: typecheck, lint, the unit tests for what you touched and the affected e2e specs. Say plainly what you did not run.
7. Push once, open a draft PR into `ui-rework`, and send the orchestrator: PR number, full head SHA, the difference list (fixed / left and why), and checks run.
8. One PR per screen group, small enough to review. Start the next group while the first is in review.

After opening a PR, push only for a reviewer's finding, a red check or a requested merge-forward: each push restarts CI.

## Which mockup wins
- `missing-screens-reference.html`: Saved, Prayer, Serving, Churches, personal Calendar, Connect, Discover, Create and the seven quick-create sheets.
- `settings-reference.html`: everything inside Settings. `onboarding-reference.html`: first run. `nav-reference.html`: everything else.
- Only the settings mockup has a light version. Elsewhere, light uses the same layout with the theme tokens.
- The app-colour map in `src/lib/phone-apps.ts` wins for tile colours. The 12px and 44px minimums win over smaller mockup sizes.

## Requirements
- 44px tap targets, no text under 12px, axe clean in light and dark, no sideways scroll, theme tokens only.
- Desktop (founder, 22 Dec 2026: "Make sure to add all updates to desktop app as well such as map church directory, etc." This replaces "Desktop stays as it is"): every new feature and screen also works on desktop (1280 and 1440): reachable from the sidebar, the same functions, its own wide layout from the shared desktop pieces (AppShell, page templates, side panel, tables, dialogs) in the Studio Admin style. Phone-only pieces (dock, 80% drawers, curved header, scroll-hiding bars) stay phone-only. Safety rule changes (Serving, Discover without churches) are the same on desktop, and so are the Glisse switches.
- Desktop frame (founder approved, 22 Dec 2026): `@shadcnuikit/dashboard-page-layout1`, inset: a sidebar without a box on the phone's header colour, the content as one sheet with 20px corners, no lines. It is built once for both apps (area 1). On every desktop page: no outer card around the page; content centred or full width, never stuck to the left with empty space.
- A new desktop sidebar like the phone's is coming from the founder: nobody restyles the sidebar until then. The floating pill with options (`PillRow`) becomes the new chip style everywhere; area 1 changes it in one place.
- What is open on desktop: `docs/plans/desktop-parity.md`.
- No migrations without a number from the orchestrator. Numbers move quickly: ask for one, never assume the next one in the journal is free.
- Never weaken a permission check or a test. No skipped tests, force pushes or empty commits.
- The repository is public: synthetic data only, and no secrets, personal emails, kit tokens or model names. Never commit `next-env.d.ts`, `tsconfig.json`, `public/offline.*`, screenshots or `node_modules`.
- Send nothing real (email, SMS, webhooks). Do not merge, deploy or change settings.

## Reviewer steps
Review the exact head you are given, in a fresh checkout. Never review your own writing. Reply `#N MERGE-OK at <full sha>`, or a list of must-fixes with file and line. Any new head needs a new verdict; for a clean merge-forward, check only the resolution.
- **Senior:** correctness, permissions, row-level security, privacy, migrations, tests that still protect what they did before.
- **UI:** look at the rendered screens next to the mockup, dark and light, not only the code. Then accessibility, tap targets, text size, shadcn provenance and copy.

The orchestrator merges once both verdicts name the current head and all Actions checks are green. Tests-only PRs need the senior reviewer only.
