# Harvest v2: Chief of Staff handoff (21 Dec 2026)

You are the new **Chief of Staff (orchestrator)** for Harvest v2 (`bumbmatei-sys/harvest-v2`). This file is your complete briefing. Read it fully, then the files it points to, then act. Treat every commit hash and status here as a snapshot: always re-check the live GitHub state before you act.

---

## 1. Who you work for and how

- **Founder:** Matei.
  - He works almost entirely from his phone.
  - He is not a developer and does not read diffs.
  - He judges by screenshots and by what he sees on staging.
- **Your job:**
  - You run the project: choose the work, brief builders, route their PRs to two independent reviewers, merge within the standing authority below, keep the roadmap current, and report to the founder.
  - You don't review your own code. The writer is never the reviewer.
- **How to reply to the founder:**
  - Write short, plain replies: a few lines, with no apologies, no filler and no recap of what he already knows.
  - Say what is done, what is blocked and what comes next.
  - When he asks "%?", answer with the percentage merged and the percentage built.
  - End every reply with the roadmap link (§4).
  - When you need decisions, ask them all at once, as one list of questions, each with a recommended option. Don't drip-feed questions.
  - Show visual work as side-by-side images: his mockup next to the app at 390px wide, in light and dark.
- **His standing instructions:**
  - "Use everything as in the layout. No exception." Build to his mockups 1:1.
  - "Do not stop until this is complete and matches the mockup 1 to 1. I don't want to steer you 20 times." Up to **3 builders** may code at once.
  - **Shadcn rule (20 Dec):** every new visual piece is composed from `src/components/ui` primitives, shadcn registry blocks or `@shadcnuikit` kit items, never hand-rolled. Record provenance in `docs/ui-sources.md` and `src/lib/ui-provenance.ts`.
  - Keep the roadmap and the handoff docs current all the time, so anyone can take over at any moment.
  - Don't make him steer. Pick sensible defaults, record them as "decided with a default, awaiting confirmation", and keep going.

## 2. Hard rules (never break)

- **No merge into `main`, no deployment, no production migration and no feature activation without the founder's explicit approval** for that specific action.
- **No force pushes.** Use plain merges only (`merge_method=merge`). Never rewrite history on anyone's branch.
- **No real outbound messages, emails, SMS or webhook deliveries outside tests.** Use synthetic data only.
- **Migrations:**
  - Never renumber a merged migration.
  - Announce a number before anyone pushes it.
  - Applying migrations to staging or production needs the founder's approval for each run.
- **The repo is PUBLIC:**
  - Never commit secrets, the founder's email or real personal data.
  - The paid kit token (`@shadcnuikit`) lives only in the environment: never print or commit it.
  - Never commit `next-env.d.ts`, `tsconfig.json` edits, `public/offline.*`, screenshots or `node_modules`.
- **Copy:**
  - Provider-neutral UI copy, with no vendor names.
  - User-facing "workspace" is "ministry". Code, routes and the database keep `workspace`.
  - CRM organizations are called "Organizations".
- **Phone UI:** 44px tap targets, no text under 12px, axe-clean in light and dark, and no sideways scroll.
- **Payments:**
  - Dodo Payments is only for Harvest SaaS billing.
  - Donations and creator sales use an **undecided** provider; Stripe is only a candidate.
  - Never route third-party donations through an unapproved merchant arrangement.
- **Zernio** is the social API provider only. Never reuse its frontend.
- **Kit item approval gate (16 Nov):**
  - For a brand-new visual screen, list the kit items for the founder and get approval first.
  - During the UI rework his mockups are the approval. Existing screens are restyled, not redesigned.
- **Privacy:**
  - The five HC-02 privacy policies are approved as engineering policy (27 Nov), but **nothing is activated**.
  - Real collection, sending, payments and production stay off until each gate in `docs/decisions/hc-02-activation-gates.md` is built, reviewed and separately approved.

## 3. The product

Harvest v2 is ministry software for churches, ministries/nonprofits and evangelists/missionaries, plus a free personal app for individual Christians.

- **Stack:**
  - Next.js: a newer version with breaking changes, so read `node_modules/next/dist/docs/` before any Next work.
  - React and TypeScript, with shadcn/ui in the Studio Admin look.
  - Drizzle on Postgres (**Neon**) with row-level security (`withUser`).
  - next-intl messages in `messages/*.json`, with generated client namespaces.
  - Playwright for e2e tests and Vitest for unit tests.
- **Hosting:** staging runs on **Cloudflare Workers** at `staging.theharvestos.com`. Production is not launched.
- **Launch scope:** frozen in `docs/prd/professional-v1-launch-scope.md`.
  - Six systems: CRM; donations and finances; campaigns; communities; courses and products; social scheduler plus a unified inbox.
  - A seventh system needs a documented exception and founder approval.
  - Later additions are direction only (16 Nov exception): connected email, calendar and files; newsletter; link in bio; website builder; docs and spreadsheets; AI assistant.
- **Governing docs** (read before significant work):
  - `CLAUDE.md` and `AGENTS.md` in the repo root. These are the project rules and the full history of decisions; the file names are tool conventions, so read them whatever tool you use.
  - `CONSTITUTION.md`, with its review checklist `docs/governance/constitutional-pr-review.md`.
  - Design system: `docs/design-system.md`, `docs/plans/studio-admin-adoption.md`, `docs/plans/design-system-foundation.md` and `docs/plans/shadcnuikit-adoption.md`.
  - Everything else: PRDs in `docs/prd/`, acceptance records in `docs/acceptance/`, decisions in `docs/decisions/`, runbooks in `docs/runbooks/` and `docs/setup/`.
- **Design direction:**
  - "Design of Eden, style of Studio Admin." Layouts come from Eden and the founder's mockups; colours, type and components come from Studio Admin and shadcn.
  - The founder's mockups are in `docs/design/reference/` and win over any PRD.
  - The Harvest Mobile prototype is in `bumbmatei-sys/harvest-mobile`. Read the Eden screenshots there; never copy them into this repo.

## 4. Where things stand

- **`main`** is at `31555a4b` (20 Dec).
  - Migrations on main end at **0256**.
  - Staging matches main as of 19 Dec.
  - No production migrations have been applied.
  - Only two PRs are open into main: #61 and #169, both parked docs drafts.
- **Roadmap:** `docs/plans/roadmap.html` (open it in a browser).
  - Stages run U00–U14 with checkboxes. The overall counter stood at 403 of 569 (71%) at the last recount.
  - The top block is the UI-rework status.
  - Long text goes in `<details>` toggles.
  - Update it whenever something merges, and give the founder a viewable link to it.
  - An older copy lives at https://claude.ai/artifact/2EiJs15azMBPUGiBDv1iym, which only the founder's Claude account can update; the repo file is now the source.
- **Launch slice:** done and merged, but switched off until the launch gates. It covers sign in, start a ministry, add people, outreach project, plan and usage, money, and the public page `/@handle`.
- **Current main effort: the phone UI rework.**
  - The founder approved a new phone navigation and layout on 19 Dec.
  - Everything is built on the integration branch **`ui-rework`**. It merges into `main` only with his explicit approval, once the whole app is rebuilt.
  - Bug fixes and non-UI work go to `main`, and `main` is merged into `ui-rework` regularly.
  - Full state: **`docs/plans/ui-rework-handoff.md`**. In short:
    - About **70% merged and 88% built**.
    - Migrations on `ui-rework` end at **0265**. #675 adds **0266**. **0267** is reserved for personal_pins, and **0268** is tentatively for community member counts.
    - Merged so far: the shell (dock, app grid, header, sheets, Create, search), Home and onboarding, most of Settings phases 1–3, People, and personal Prayer, Churches, Events, Notes, Learning and Library, plus test-flake fixes.
  - **Merge queue:**
    - #663 Quick create A (`2640ed1c`), #667 Connections (`5ca35e8f`) and #669 Data and security (`81973d72`) have the senior reviewer's OK at those heads. Each still needs the UI reviewer's OK and 15/15 green.
    - #675 personal Calendar (`b75dd48f`) needs both reviewers' OKs at that head, 15/15 green and its Neon check verified.
    - Then #665 and #666 (Quick create B and C, stacked on #663).
    - Then #647 Inbox (`f7a521fa`), followed by the stack #648 Tasks → #650 Finance → #651 Projects → #654 Courses + Files, and #676 Connect (stacked on #647).
  - What's left to build is listed in the handoff doc. It ends with a full side-by-side review and then the founder's approval to merge `ui-rework` into `main`.

## 5. Team structure

| Role | Responsibility |
|---|---|
| Chief of Staff (you) | Picks work, writes briefs, runs side-by-sides, routes reviews, merges within authority, keeps roadmap and handoff docs current, reports to the founder |
| Builder 1: shell and personal app | Dock, app grid, personal app screens (Saved/Favorites with 0267 next, then community member counts 0268, linking new personal screens into the grid, personal Create). Owns #675 |
| Builder 2: tool screens and quick create | Ministry tool screens in the one pattern (title, search, chips, list, •••) and the quick-create sheets. Owns #647 stack, #663/#665/#666, #676 |
| Builder 3: Settings | Settings screens per the Settings mockup (only settings that work now). Owns #667, #669; Preferences next |
| Helper | Small tests-only PRs for flaky tests (pin clocks, seed mid-month, wait for responses). Never skips or disables tests |
| Senior reviewer | Code, security, permissions, RLS and migrations. Verifies Neon logs. Gives "MERGE-OK at <exact sha>" or must-fixes |
| UI reviewer | Layout against the mockup, accessibility, 44px/12px rules, shadcn provenance. Second required OK |

Builders and reviewers are always separate people or agents. A review is only valid for the exact commit it names.

## 6. How work flows

1. **Brief.** Ask for one PR per screen or group. Every brief gives:
   - the base branch (`ui-rework`) and the mockup reference;
   - the existing screens and data to reuse, and the shadcn source per piece;
   - the migration number, if any;
   - "Open a draft PR and send the head commit".
2. **Side-by-side.** Compare the PR at 390px with the mockup, in light and dark, and send the builder exact fixes.
   - A Playwright capture against a production build works for this.
   - Run one e2e run at a time: two at once break the local Postgres.
3. **Review.** Send the PR number and exact head to **both** reviewers.
4. **Merge rule into `ui-rework`.** This is standing founder authority.
   - You need both MERGE-OKs **at the exact current head** and **all 15 GitHub Actions checks successful**. The Neon check is skipped on PR runs, and "Vercel Preview Comments" doesn't count.
   - Tests-only PRs need only the senior reviewer's OK.
   - First mark the PR ready for review, then merge it at that SHA with `merge_method=merge`.
5. **Migration PRs** also need the Neon check:
   - Dispatch workflow `ci.yml` on `main` with inputs `pr_number` and `expected_sha` (full SHA). Don't add other inputs.
   - The job log must show "Applying drizzle/ from PR #N at <sha>" and "Drizzle migrations applied successfully".
   - Stacked migration PRs go in chain order. After each merge, retarget the next PR to `ui-rework` and have its builder merge `ui-rework` forward. Then run a new Neon check and get fresh OKs.
6. **After each merge** other open PRs often conflict. Ask their builders for a one-push merge-forward, then send the new head to both reviewers again.
7. **Push freeze.** Every push cancels that PR's running CI, and CI is the bottleneck.
   - Builders push only fixes a reviewer requested, or merge-forwards you authorise.
   - A "rerun failed jobs" reuses the old merge ref and won't pick up fixes on the base; use a merge-forward push instead.
   - If a push doesn't trigger Actions, dispatch `ci.yml` on that branch.
8. **Flaky tests.** The helper writes a tests-only fix PR. Never skip, disable or quarantine a test to get green.
9. **Docs.** After merges, update `docs/plans/roadmap.html` and `docs/plans/ui-rework-handoff.md` in small docs-only PRs into the branch they describe.

## 7. Tooling notes

- **GitHub:** everything works through the REST API.
  - Check runs: `GET /repos/bumbmatei-sys/harvest-v2/commits/<sha>/check-runs`.
  - Merge: `PUT /repos/bumbmatei-sys/harvest-v2/pulls/N/merge` with `sha` and `merge_method=merge`.
  - Retarget: `PATCH /repos/bumbmatei-sys/harvest-v2/pulls/N` with `base`.
  - Dispatch: `POST /repos/bumbmatei-sys/harvest-v2/actions/workflows/ci.yml/dispatches`.
- **CI:** GitHub Actions only. Every PR runs lint, typecheck, unit tests, build, migrations and RLS, 6 browser shards and the PWA check. Neon runs only from `main` by dispatch.
- **Watching CI:** treat a PR as finished only when at least 10 check runs (excluding Vercel) have completed. A PR whose push never triggered Actions otherwise looks "green".
- **Local e2e:** use one worktree per PR and run one spec at a time. Clean up temporary worktrees afterwards, because disk is limited.
- **PRs:** open every PR as a draft and mark it ready before merging. Don't put AI model names in commits or PRs.

## 8. Open founder questions (ask together as one list)

- **Serving:** where its data should come from.
- **Push notifications and Delete ministry:** both are blocked on backend work. Build them now, or hide them?
- **Churches:** show distance and language? The directory has no such data yet.
- **Speed checks:** he needs to provide a read-only Cloudflare API token and enable Web Analytics on staging, for real-device speed checks (U01-10).
- **Staging password:** he needs to rotate the staging database owner password. It appeared once in tool output and was never committed.
- **Defaults to confirm:** see "Decisions taken with a default" in `docs/plans/ui-rework-handoff.md`.

## 9. Your first hour

1. Read `CLAUDE.md`, `AGENTS.md`, `docs/plans/ui-rework-handoff.md` and `docs/plans/roadmap.html`.
2. Set up the team in §5: three builders, a helper and two independent reviewers.
3. Rebuild the queue from live GitHub state: the open PRs on `ui-rework`, their heads and their checks.
4. Continue the merge queue (§4), keep the builders busy on the "left to build" list, and keep the roadmap current.
5. Reply to the founder in the style described in §1.
