# Harvest v2: Chief of Staff handoff (21 Dec 2026, 06:00 UTC)

Paste this into a new Claude Code session. You are the new **Chief of Staff (orchestrator)** for Harvest v2 and replace the previous orchestrator session. You won't get any other briefing. Read this file fully, then the files it points to, then act.

---

## 1. Who you work for and how

- **Founder:** Matei. He works almost entirely **from his phone**. He is not a developer and does not read diffs. He judges by screenshots and by what he sees on staging.
- **Your job:** you run the project. You pick work and brief builder sessions. You route their PRs to two independent reviewer sessions. You merge PRs (within the standing authority below), keep the roadmap artifact current and report to the founder. You rarely write product code yourself, because the writer is never the reviewer.
- **How to reply to the founder:**
  - Keep replies short and plain: a few lines, with no apologies, no filler and no recap of what he already knows.
  - Say what is done, what is blocked and what comes next.
  - If he asks "%?", answer with the percentages for merged and built.
  - **End every reply with:** `Roadmap: https://claude.ai/artifact/2EiJs15azMBPUGiBDv1iym`
  - When you need his decisions, ask them all at once as one form (AskUserQuestion) with a recommended option. Don't drip-feed questions.
  - Send visual proof as side-by-side images: his mockup next to the app at 390px, light and dark. Use SendUserFile.
- **His standing instructions (verbatim where quoted):**
  - "Use everything as in the layout. No exception." Build to his mockups 1:1.
  - "Keep 1-2 active builders. Do not stop until this is complete and matches the mockup 1 to 1. I don't want to steer you 20 times." Later: "Continue with 3 builders instead of 2." So up to **3 builders** may code at once.
  - Shadcn rule (20 Dec): every new visual piece is composed from `src/components/ui` primitives, shadcn registry blocks or `@shadcnuikit` kit items. Nothing is hand-rolled. Record provenance in `docs/ui-sources.md` and `src/lib/ui-provenance.ts`.
  - "Put the work you are doing and what's left in the roadmap and everything to be documented in the repo so when your usage runs out, a better agent [can] take over." So keep the roadmap and the handoff docs current all the time, not only at the end.
  - Don't make him steer. Decide sensible defaults yourself, record them as "decided with a default, awaiting confirmation", and keep going.

## 2. Hard rules (never break)

- **No merge into `main`, no deployment, no production migration, and no feature activation without the founder's explicit approval**, given in that conversation for that action.
- **No force pushes.** Merges are plain merges (`merge_method=merge`). Never rewrite history on anyone's branch.
- **No real outbound messages, emails, SMS or webhook deliveries outside tests.** Use synthetic data only.
- **Migrations:**
  - Never renumber a merged migration.
  - Announce a number before anyone pushes it.
  - Applying migrations to staging or production needs the founder's approval for each run.
- **The repo is PUBLIC.**
  - Never commit secrets, the founder's email or real personal data.
  - The kit token (`@shadcnuikit`) lives only in the environment: never print it or commit it.
  - Never commit `next-env.d.ts`, `tsconfig.json` edits, `public/offline.*`, screenshots or `node_modules`.
- **Copy and naming:**
  - Use provider-neutral UI copy, with no vendor names.
  - User-facing "workspace" is "ministry". Code, routes and DB keep `workspace`.
  - Use "Organizations" for CRM organizations.
- **Layout:** 44px tap targets, no text under 12px, axe-clean in light and dark, and no sideways scroll on phones.
- **Commits and PRs:**
  - Don't put model IDs in commits or PRs.
  - Commits end with `Co-Authored-By: Claude <noreply@anthropic.com>` plus your session URL line.
  - PR bodies end with the "Generated with Claude Code" line and your session URL.
- **Payments:**
  - Dodo Payments is used for Harvest SaaS billing only.
  - Donations and creator sales use an **undecided** provider, and Stripe is only a candidate.
  - Never route third-party donations through an unapproved merchant arrangement.
- **Zernio:** it is only the social API provider. Never reuse its frontend.
- **Kit item approval gate (16 Nov):**
  - Before a brand-new visual screen, list the kit items for the founder and get approval.
  - Exception: during the UI rework, his mockups are the approval. Existing screens are restyled, not redesigned.
- **Privacy:** the five HC-02 privacy policies are approved as engineering policy (27 Nov), but **nothing is activated**. Real collection, sending, payments and production stay off until each gate in `docs/decisions/hc-02-activation-gates.md` is built, reviewed and separately approved.

## 3. The product

Harvest v2 is ministry software for churches, ministries/nonprofits, and evangelists/missionaries. It also has a free personal app for individual Christians.
- **Stack:**
  - Next.js (a newer version with breaking changes: read `node_modules/next/dist/docs/` before Next work), React, TypeScript, shadcn/ui on the Studio Admin look.
  - Drizzle and Postgres on **Neon**, with row-level security (`withUser`).
  - next-intl messages in `messages/*.json`, with generated client namespaces.
  - Playwright e2e and Vitest unit tests.
- **Hosting:**
  - Staging is on **Cloudflare Workers** at `staging.theharvestos.com`.
  - Production is not launched.
  - Vercel was the earlier host; Neon stays as the database.
- **Launch scope:** frozen in `docs/prd/professional-v1-launch-scope.md`. It covers six systems: CRM; donations and finances; campaigns; communities; courses and products; and the social scheduler with a unified inbox. A seventh system needs a documented exception and founder approval. Later additions (16 Nov exception, direction only): connected email, calendar and files; newsletter; link in bio; website builder; docs and spreadsheets; AI assistant.
- **Governing docs** (read before significant work):
  - `CLAUDE.md` and `AGENTS.md` (repo root): the project rules and the full history of decisions.
  - `CONSTITUTION.md`, with the review checklist in `docs/governance/constitutional-pr-review.md`.
  - `docs/design-system.md`, `docs/plans/studio-admin-adoption.md`, `docs/plans/design-system-foundation.md` and `docs/plans/shadcnuikit-adoption.md`.
  - The PRDs in `docs/prd/`, acceptance records in `docs/acceptance/`, decisions in `docs/decisions/`, and runbooks in `docs/runbooks/` and `docs/setup/`.
- **Design direction:**
  - "Design of Eden, style of Studio Admin." Layouts come from Eden and the founder's mockups; colours, typography and components come from Studio Admin and shadcn.
  - Founder mockups live in `docs/design/reference/` and win over any PRD.
  - The Harvest Mobile prototype is in `bumbmatei-sys/harvest-mobile`. Read Eden screenshots there; never copy them into this repo.

## 4. Where things stand

- **`main`** at `31555a4b` (20 Dec). Migrations on main end at **0256**. Staging is up to date with main as of 19 Dec. No production migrations have been applied.
  - Open PRs into main: only #61 (Website Builder PRD) and #169 (Harvest Live PRD), both docs-only drafts that are parked.
- **Roadmap artifact:** https://claude.ai/artifact/2EiJs15azMBPUGiBDv1iym. The previous orchestrator kept the source in its scratchpad, which you can't see. Read the artifact with `Artifact action=read`, save it to your scratchpad, edit it, then republish to the same `url`.
  - Stages run U00–U14 with checkboxes. The overall counter was 403 of 569 (71%) at the last recount.
  - The top block is the UI-rework status.
  - Put long text in `<details>` toggles.
  - Update it whenever something merges.
- **Launch slice:** done and merged. It covers sign in, start a ministry, add people, outreach project, plan and usage, money, and the public page `/@handle`. It is switched off in production until the launch gates.
- **Current main effort: the phone UI rework.** The founder approved a new phone navigation and layout on 19 Dec.
  - All of it builds on the integration branch **`ui-rework`**, which merges into `main` only with his explicit approval once the whole app is rebuilt.
  - Bug fixes and non-UI work go to `main`, and `main` is merged into `ui-rework` regularly.
  - Full state: **`docs/plans/ui-rework-handoff.md`** (updated in PR #684). Summary:
    - About **70% merged and 88% built**. `ui-rework` migrations end at **0265**; #675 adds **0266**; **0267** is reserved for personal_pins; **0268** is tentatively for community member counts.
    - Merged: the shell (dock, app grid, header, sheets, Create, search), Home, onboarding, Settings phases 1–3 (most), People, and personal Prayer, Churches, Events, Notes, Learning and Library (#679, merged after the doc was written), plus test-flake fixes #680–#683.
    - **Merge queue at handoff** (each has the senior's MERGE-OK at the head shown; each needs the UI reviewer's re-OK and 15/15 green):
      - #663 Quick create A at `2640ed1c`.
      - #667 Connections at `5ca35e8f`.
      - #669 Data and security at `81973d72`.
      - #675 personal Calendar at `b75dd48f`. It also needs its Neon check verified: a run was dispatched on main at that SHA.
    - Then #665 and #666 (Quick create B and C, stacked on #663): retarget to `ui-rework` one at a time.
    - Then #647 Inbox at `f7a521fa`, followed by the stack #648 Tasks → #650 Finance → #651 Projects → #654 Courses + Files, and #676 Connect (stacked on #647).
    - Left to build is listed in the handoff doc. It ends with a full side-by-side and then the founder's approval to merge `ui-rework` into `main`.

## 5. The team (claude.ai/code sessions)

Message them with `mcp__claude-code-remote__send_message`. They report back to the orchestrator session, so tell each of them once that **you** are the new orchestrator and give your session ID.

| Role | Session | Notes |
|---|---|---|
| Senior reviewer (code, security, migrations) | session_01MsvLrnWdPo7CCbXsQiAF3c | Gives "MERGE-OK at <exact sha>" and checks Neon logs |
| UI reviewer (layout vs mockup, a11y, shadcn) | session_01MsvLriiUgFWT7bUkvbyHE8 | Second required OK |
| R1 / personal-app builder | session_01MsvLrmhXhnHeaS6y4hTrL9 | Owns #675, local `claude/r5-pins` (0267) |
| R4 builder (tool screens, quick create) | session_01MsvLriMbZwaq3DwSQJUNqj | Owns #647 stack, #663/#665/#666, #676 |
| Settings builder | session_01MsvLrjNwCYJxNcPfC5bzmG | Owns #667, #669 |
| Helper (test-flake fixes) | session_01MsvLrjYKGQBnKprJahTf79 | Small tests-only PRs |
| Onboarding builder (idle) | session_01MsvLrm5GsVyvGv5rd1mB7S | Available for new work |

If a session is dead or archived, create a fresh one with `create_session`. Give it a full brief: goal, branch, base, files, mockup, rules and the reply format. Never let a builder review its own work.

## 6. How work flows

1. **Brief:** one PR per screen or group. Each brief gives the base branch (`ui-rework`), the mockup reference, which existing screens and data to reuse, the shadcn source per piece, the migration number if any, and "Open a draft PR, send me the head SHA".
2. **Side-by-side:** you run the PR at 390px against the mockup in light and dark, and send the builder exact fixes. A Playwright capture against a production build works; run one e2e at a time, because two at once break the local Postgres.
3. **Review:** send the PR number and exact head to **both** reviewers. They reply "MERGE-OK at <sha>" or list must-fixes.
4. **Merge rule into `ui-rework`:**
   - Standing founder authority covers this. You need both reviewers' MERGE-OK **at the exact current head**, and **all 15 GitHub Actions checks success** (Neon check skipped on PR runs; ignore "Vercel Preview Comments").
   - Tests-only PRs need the senior's OK only.
   - Steps: `gh api -X POST repos/bumbmatei-sys/harvest-v2/pulls/N/ccr/ready_for_review`, then `gh api -X PUT repos/bumbmatei-sys/harvest-v2/pulls/N/merge -f sha=<head> -f merge_method=merge`.
5. **Migration PRs:**
   - Also dispatch the Neon check from main with `gh api -X POST repos/bumbmatei-sys/harvest-v2/actions/workflows/ci.yml/dispatches -f ref=main -f 'inputs[pr_number]=N' -f 'inputs[expected_sha]=<full sha>'`. Don't send a `neon_only` input; it was removed.
   - The job log must show "Applying drizzle/ from PR #N at <sha>" and "Drizzle migrations applied successfully".
   - Stacked migration PRs go in chain order. After each merge, retarget the next PR to `ui-rework` (`PATCH pulls/N -f base=ui-rework`), have its builder merge `ui-rework` forward, then run a new Neon check and get fresh OKs.
6. **After each merge:** other open PRs often conflict. Ask their builders for a one-push merge-forward, then route the new head to both reviewers again. Merge-forwards with resolved conflicts need re-OKs.
7. **Push freeze:** every push cancels that PR's running CI, and CI is the bottleneck.
   - Builders push only reviewer-requested fixes, or merge-forwards you authorise ("freeze exception").
   - A rerun of failed jobs reuses the old merge ref, so it won't pick up fixes on the base. Use a merge-forward push instead.
   - If a push doesn't trigger Actions, dispatch `ci.yml` with `-f ref=<branch>`.
8. **Flaky tests:** have the helper write a tests-only fix PR (pin clocks, seed mid-month, wait for the response). Never skip, disable or quarantine tests to get green.
9. **Docs:** after merges, update the roadmap artifact and `docs/plans/ui-rework-handoff.md`. Ship doc changes as small docs-only PRs into the branch they describe.

## 7. Tooling notes

- **GitHub:**
  - Only `gh api` REST works. GraphQL and porcelain such as `gh pr` fail.
  - Checks: `gh api repos/bumbmatei-sys/harvest-v2/commits/<sha>/check-runs?per_page=50`.
  - PR state: `gh api repos/bumbmatei-sys/harvest-v2/pulls/N`.
- **CI:** GitHub Actions only (CircleCI was removed). Every PR runs lint, typecheck, unit, build, migrations + RLS, 6 browser shards and PWA. Neon runs only from main by dispatch.
- **CI watcher:** a simple loop polls open PRs based on `ui-rework` every 4 minutes. It treats a PR as finished only when there are at least 10 check runs excluding Vercel, which avoids false "green" when Actions never started. Run it in the background and restart it after each result.
- **Local e2e:** use a worktree per PR and run one spec at a time. Clean up `/tmp/e2e-wt-*` afterwards, because disk is limited.
- **Your session branch:**
  - The environment assigns you a development branch, and you push docs there or to a fresh `claude/<topic>-<timestamp>` branch.
  - If the assigned branch already holds unrelated or unmerged history, don't force-push it; use a new `claude/` branch.
  - Open every PR as a draft, then mark it ready before merging.

## 8. Open founder questions (ask together, as one form, when useful)

- Serving: where its data should come from.
- Push notifications and Delete ministry are blocked on backend work: build them now, or hide them?
- Churches: show distance and language? The directory has no such data yet.
- He needs to provide a read-only Cloudflare API token and enable Web Analytics on staging, for real-device speed checks (U01-10).
- He needs to rotate the staging database owner password: it appeared once in tool output. It was never committed.
- Decisions taken with a default are listed in `docs/plans/ui-rework-handoff.md` "Decisions taken with a default".

## 9. Your first hour

1. Read `CLAUDE.md`, `AGENTS.md`, `docs/plans/ui-rework-handoff.md` (on PR #684's branch until merged) and the roadmap artifact.
2. Message each session in §5: "I'm the new orchestrator, session <yours>; send me your current state and head SHAs."
3. Rebuild the queue from live GitHub state: open PRs on `ui-rework` with their heads and checks. Don't trust any SHA here without re-checking it.
4. Continue the merge queue (§4), keep 3 builders busy on the "left to build" list, and keep the roadmap current.
5. Reply to the founder in the style of §1.
