# Start a ministry wizard: acceptance record

Branch `claude/ministry-wizard` (launch slice step 2), no migration. Kit item `onboarding-screen3` (Shadcn UI Kit, premium, approved by the founder on 17 Dec 2026); provenance in `docs/ui-sources.md` ("Start a ministry wizard") and `src/lib/ui-provenance.ts` (`kitProvenance` and `kitApprovals`).

## What changed

* `/workspaces/new` shows `StartMinistryWizard` (`src/components/start-ministry-wizard.tsx`): type (church, ministry or nonprofit, evangelist or missionary, or Skip), ministry name, goal (optional). Create goes through the existing `POST /api/workspaces`. The goal chooses where the new ministry opens (paths read from the navigation registry in `src/lib/start-ministry-paths.ts`, so they cannot drift; a unit test asserts each is a real page route): people → People, community → Communities, courses → Courses, giving → Fundraising (`/giving/fundraising`), project → Campaigns (`/campaigns`); skipping the goal opens Home, and so does a goal whose page the new owner would not see (feature switch off, for example Fundraising in production; same `visibleTo` rule as the sidebar, per ministry type).
* The page is full-screen with no AppShell (founder feedback 18 Dec 2026): logo, step count and a Sign out button in the top row; no sidebar, header breadcrumb or phone dock. `kit-pr2-shell.spec.ts` checks the no-ministry account menu on `/profile` instead of `/workspaces/new`, because that menu lives in the shell this page no longer has.
* An account that already owns a ministry is redirected to its Home by the existing landing rule (PR #603); unchanged.
* Free forever: no plan, trial, card or billing text anywhere in the flow.
* Phone: one question per step, sticky bottom actions, 44px targets, no helper paragraphs. Desktop: number-key shortcuts and the keyboard hint row.
* `WorkspaceForm` and its catalogue namespace removed (no other consumer); `AudienceField` stays (ministry settings).
* E2E specs that created a ministry through the old single form use `startMinistry` (`tests/e2e/helpers/ministry.ts`).

## Not done / limits

* The goal answer is not stored (no column; no migration authorised); it only picks the landing page.
* `/account/onboarding` is the free-account profile step (HC-08) and is unchanged; the landing rule still sends a fresh account to `/account/welcome`.
* The kit's `questionnaire` primitive is not published in the registry (404), so the steps are plain state on Harvest parts.
* Creator ministry type is not offered here (Communities workspace only); the API still accepts it.

## Tests

* `tests/e2e/ministry-wizard.spec.ts`: each step at 390 and 1440, light and dark, axe (wcag 2a, 2aa, 21aa, 22aa), no horizontal scroll, 44px targets, number key (only while focus is inside the wizard, WCAG 2.1.4), validation (empty, whitespace, over 100), Back keeps answers, skip type, each type recorded, Home landing, already-owns redirect and 409, server refusal shown. Screenshots in `WIZARD_SHOTS` or `test-results/wizard`.
