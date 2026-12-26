# Ministry plan enforcement

> **New numbers approved on 24 December 2026, not yet in the code:** names Pro and Max, storage 25 and 50 GB, newsletter 10,000 and 11,000, one shared pool of
> external connections (0 / 2 / 4 / 8) in place of social accounts, and notification emails. See the [pricing PRD](../prd/freemium-pricing-business-model.md) and the
> [roadmap](../plans/plans-and-addons-roadmap.md), steps 1 and 4. The text below describes what the code does today.

Ministry plans (Free, Starter, Pro, Max; the stored id of Max is `organization`) set how many records a ministry may hold and which paid features it includes. The catalog is
`src/lib/plan-catalog.ts`; the usage and capacity service is `src/server/plans.ts`; the data is migration `0244_ministry_plans` (`ministry_plans` and
`ministry_plan_changes`). The catalog follows `docs/prd/freemium-pricing-business-model.md` section 3 (PR #589).

## The switch

| Variable | Value | Effect |
|---|---|---|
| `HARVEST_PLAN_ENFORCEMENT` | unset (default), or any value other than `enforced` | Nothing is refused. Usage is still readable and the plan data is still written. |
| `HARVEST_PLAN_ENFORCEMENT` | `enforced` | Each create and activate path listed below refuses a change that would pass its meter's limit, and each paid-only feature is refused on a plan that does not include it. |

- Off is the default everywhere. The setting works the same in production; the founder approved that on 26 December 2026. Nothing sets it: it stays off until it is set in a deployment.
- Staging may set `enforced` to test the Free, Starter, Pro and Max limits end to end.
- The switch never switches on a feature that is hard-off elsewhere (for example `HARVEST_COMMUNITIES`, the newsletter automation flag or
  `OFFICE_INTEGRATION_ENABLED`). A plan only adds a refusal; it cannot enable anything.

## What is refused, and what never is

Refused under enforcement, at creation or activation only:

- admin seats (owner and admin roles) through role changes and invitation acceptance, and through the seed helper `putMember`;
- contacts (manual create and the CRM import commit; an import row over the cap is recorded as an error and the rest of the import continues);
- active projects (a campaign becoming active), tasks (creation and the next occurrence of a repeating task), communities and community members;
- courses and digital products (catalog creation), active events (publishing), active CRM forms (publishing a form that is not live), QR codes and links
  (publishing), active fundraisers (opening), storage (every upload path, by byte size), connected social accounts (including external blog connections),
  newsletter sends (per recipient, in the calendar month UTC), active automations (turning one on), extra locations beyond the first (multi-campus),
  and the Office connection (`startConnect`). External blog connections are refused on a plan without the `externalBlogs` feature (Free), and they are
  not social networks, so they do not count toward connected social accounts.

Never refused by a plan: reading, exporting, editing an existing record, archiving, unpublishing, erasure, consent withdrawal, unsubscribe, account
deletion and the data export. A downgrade leaves records over the cap readable; it only blocks new ones.

## Staff override

`ministry_plans.staff_override = 'all_features'` makes every meter and feature unlimited for that ministry. It is set by an operator with database access
(for example a staging or test ministry). No application route writes it, and the owner's plan change does not clear it.

## Harvest's own ministries

A ministry whose current owner is on the staff list with the role owner has no plan limits, and the storage safety limits do not apply to it (migration
`0452_owner_plan_exempt`). The database decides it from the staff list and the ministry's membership; no address, setting or request value does. It ends when
the role is lowered or taken away or the ministry changes owner. Admins and helpers on the staff list get nothing. The plan page says "No limits", as it does
for the operator's override. Limits against misuse stay.

## Plan changes

Owners change the plan (`plan:manage`, owner only); owners and admins read usage (`plan:read`). Each change writes a `ministry_plan_changes` row and an
audit entry in the same transaction. No route exposes a plan change yet: an upgrade is a paid change and waits for the billing gate (Dodo, after the LLC
is open and the founder approves activation).

## Database access

Counts run in `ministry_plan_count` and the event status in `ministry_plan_event_status`, both SECURITY DEFINER. They read the metered tables through the
owner read policy `ministry_plan_count_read`, which applies only while the definer has set `app.ministry_plan_count` (transaction-local, restored before
return) for the signed-in ministry (`app.tenant_id`). `blog_scope_clear`, `account_self_reset` and `community_definer_reset` clear that flag with the other
definer flags, so a scope change cannot leave it set.

## Concurrency

Each capacity check takes a per-ministry, per-meter transaction advisory lock (`ministry_plan_meter`) and counts the canonical records after the lock.
Two creates in one ministry therefore cannot both take the last slot, and the lock ends with the transaction that took it.

## Public ways in (30 days or 100 extra people)

See `docs/decisions/free-plan-public-intake.md`. The counting is the database's (migration 0404); the server sets `app.plan_intake` only when
enforcement is on, so with it off no period ever starts and nothing closes. A new public way in must call `markPublicIntake` in the transaction that may
add a person and `intakeClosed` before it shows or takes a form (`src/server/plan-intake.ts`).

## Not enforced yet (TODO)

- **Church referrals** create the person inside a SQL definer. Accepting one is a staff action and is not refused yet.
- **Website builder and custom domain** have no create path in the application yet; their gate exists in the catalog and `requireFeature`.
- **AI assistant level** is not gated: the AI trial and credit budget wait for cost measurement (PR #589, section 3).
- **Tasks**: a repeating task's completion needs room for its next occurrence; a full ministry refuses that completion.

## Verifying

- `npx vitest run --project unit tests/unit/plan-catalog.test.ts`
- `npx vitest run --project integration tests/integration/plan-entitlements.test.ts`
- Staging: set `HARVEST_PLAN_ENFORCEMENT=enforced`, create a Free ministry, reach each cap once, then confirm a Starter owner can go past it.
