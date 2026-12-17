<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

UI uses shadcn components only (npx shadcn add ...); do not build from scratch anything shadcn provides.

## Harvest Product Constitution

Before significant product, design, architecture or implementation work, read [CONSTITUTION.md](CONSTITUTION.md) and apply its governing principles once ratified (when PR #595 is merged into `main` with the founder's explicit approval). Use [the constitutional PR review checklist](docs/governance/constitutional-pr-review.md) for significant proposals and implementation PRs; record evidence, justified exceptions and blockers. Inspect existing systems and current approved requirements first, coordinate shared contracts, and verify complete user outcomes. The constitution complements all existing instructions in this file, the master design system and CLAUDE.md; it does not override applicable law, security/privacy controls, current approved scope or explicit merge, deployment, migration and activation restrictions. Resolve contradictory requirements with the founder before disputed work. Do not equate a specification, mockup or passed checklist with implementation or release approval.

## Harvest shared UI architecture

Studio Admin is the founder-approved primary visual reference for the entire application (shell, pages, tables, forms, editors, dashboards and Harvest Studio inbox). Follow `docs/plans/studio-admin-adoption.md`. Use Harvest's existing shadcn primitives and shared architecture; verify upstream file licenses before adaptation. OpenShadcnBlocks (https://openshadcnblocks.pages.dev) was previously excluded because it was inaccessible; the founder lifted that restriction on 22 Nov 2026 for its open-source blocks (stated MIT), starting with the user-profile blocks as the layout reference for link in bio. Before copying, verify the licence file and record the measured provenance in `docs/ui-sources.md` and `src/lib/ui-provenance.ts`; use only blocks you read and verify, and do not restore its nonfunctional registry aliases.

Theme direction: faithfully match Studio Admin's default colors, typography, spacing and surfaces first, across light/dark modes. Keep existing Harvest gold tokens available for a later optional theme, but do not make gold the default or add the prior palette shortlist as part of this adoption. See `docs/plans/studio-admin-adoption.md`.

Before UI work, read [the master design-system specification](docs/design-system.md), [the foundation/adoption plan](docs/plans/design-system-foundation.md), `CLAUDE.md`, the relevant module PRD and current acceptance evidence. The specification is a target, not a claim that shared engines already exist.

Search the component registry before generating UI. Until `docs/component-registry.md` is established, search `src/components`, `src/lib/theme-registry.ts`, `src/app/globals.css` and `docs/design/`; record reusable components in the first foundation pass. Extend the existing AppShell, theme tokens and CRM patterns rather than duplicating them. Keep domain permissions, consent and lifecycle rules in their owning services.

Use concise labels and useful placeholders. Do not add routine descriptions below every field (including welcome heading/message); reserve help text for consequential constraints, consent/privacy notices and actionable validation. The planned CRM filter trigger is icon-only, with an accessible “Filters” name/tooltip; its ReUI reference and behavior are recorded in `docs/plans/hc-06.md`.

Adapt external UI sources to Harvest's tokens and shadcn primitives, and record source/license evidence. Do not treat this architectural specification as authorization to enable integrations, payment processing, production intake or invitation delivery, or to merge/deploy.


**Mandatory UI architecture rule:** Studio Admin is the visual reference, not a license to copy independent screens. The purpose of this work is reusable Harvest systems. Before implementing any dashboard, list/detail, wizard, form, editor, settings page or inbox, inspect existing shared components and `docs/design-system.md` and `docs/plans/studio-admin-adoption.md`; compose or extend shared AppShell/page templates/creation wizard/EditorShell/form engine and semantic theme tokens rather than duplicate per-module UI. Keep domain logic and permissions in owning services. New abstractions need real consumers; document justified exceptions. Every UI PR must identify reused systems, consumer examples, and responsive/light-dark regression evidence. The 12 founder-selected optional themes are future token-based variants of the same system, not separate UI implementations.

## Token and Execution Efficiency

- Prefer direct implementation over unnecessary agent orchestration.
- Use MCP servers, plugins, skills and subagents only when they materially improve the result.
- Read only files relevant to the current task.
- Avoid repeatedly reading unchanged files or duplicating searches.
- Reuse existing components, utilities and architectural patterns.
- Avoid unnecessary analysis, planning and progress reports.
- Do not perform unrelated refactoring.
- Run targeted tests during development and broader tests when required by the change.
- Preserve all security, architectural and multi-tenancy requirements.
- Continue autonomously until the acceptance criteria are satisfied.
- Stop once the implementation is complete and adequately verified.
- Keep final responses concise and focused on results.
