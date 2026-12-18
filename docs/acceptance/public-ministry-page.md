# Public ministry page and Give flow

Reference: `docs/design/public-page/public-page-reference.html` (founder). Synthetic data only. Nothing here sends a message, takes a payment or stores a visitor's details.

## Routes (on `/l/[handle]`; `/@handle` serves them once the address PR is merged)

- `/l/[handle]/ministry`: header (leaf, share dialog with Copy, Give), hero (cover or soft tone, logo tile, name, handle, one-line tagline, primary location), sticky tabs Overview / About / Events, About card with Read more, upcoming events with a date box, "Partner with us", floating pill.
- `/l/[handle]/events/[slug]`: one listed public event. Missing, unlisted, draft, cancelled events and unpublished pages answer the same 404.
- `/l/[handle]/events/[slug]/rsvp` (PUT): a signed-in visitor's RSVP through the existing event rules.
- `/l/[handle]/give`: step 1 amount, step 2 the ministry's real ways to give.
- `PUT|GET /api/workspaces/[tenantId]/events/[eventId]/public-page`: owner/admin (and Communities-manage collaborators) list an event and mark it online.

## Rules checked

- Hidden by decision: languages, "What we do" and hosts (no fields exist).
- Only listed, published, not cancelled events show; the list is upcoming events, one slug also after the event ended. An online event never shows its place. Going is an aggregate count, never a name.
- RSVP: signed-out visitors see "Sign in to RSVP" with a return to the event; any signed-in visitor may RSVP to a listed public event (see `public-event-rsvp.md`). No email is sent.
- Give: no name, email, card or bank field exists. The currency shows only when a fund's own page shows the amount; it is never assumed. "Where needed most" is the default fund. With no ways to give the second step shows a neutral line.
- Contacts: the page shows no email or phone.

## Evidence

- `tests/integration/public-events.test.ts`, `public-give.test.ts` (published-only definers, RLS, grants, takedown, cross-ministry), `launch-gate-roles-events.test.ts` (new role-matrix rows for `public-page`).
- `tests/e2e/public-ministry.spec.ts`: setup through the editor, then axe (WCAG 2.2 A/AA), 44px targets and overflow at 390 and 1440 in both schemes.
- Migration `0251_event_public_pages` is additive (one table, five definers, one policy). Roll back application code first; the table can stay.

## Known follow-ups

- `/l/[handle]` still serves the link-in-bio page; switching it (or `/@handle`) to `/ministry` is one line.
- Codex's `/l/[handle]/events/[slug]/route.ts` and `/l/[handle]/give/page.tsx` collide with this PR's routes at the same paths; resolve at merge.
- About and location text come from `ministry_bio_facts` (migration 0250) and fall back to the bio line until 0250 is applied.
