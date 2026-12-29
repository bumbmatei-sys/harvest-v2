# Wave 4 Track C: Real-Postgres Security & Resilience Report

Status: **Tests and read-only assessments only.** No new features, no migration edits to `0433`/`0434`, and no PR merges or edits performed on #1120, #1123, or #1189.

---

## 1. Real-Postgres Integration Tests Added (`0433` & `0434`)

Local execution used `embedded-postgres` (via `tests/database.ts`, restricted non-superuser migration owner, real `harvest_app` and `harvest_worker` roles, and separate real `pg` connections for concurrency tests).

### `tests/integration/social-auto-dm.test.ts` — Migration `drizzle/0433_auto_dm_opt_out.sql`

- **Forced RLS & least-privilege grants on `social_auto_dm_opt_outs`:**
  - Verifies `relrowsecurity = true` and `relforcerowsecurity = true`.
  - Verifies `PUBLIC` has no `SELECT`/`INSERT`/`UPDATE`/`DELETE` privileges.
  - Verifies `harvest_app` can `SELECT` only with `social:auto_dm` in the owning tenant (owner sees row; member without `social:auto_dm` sees `[]`; cross-tenant outsider sees `[]`).
  - Verifies `harvest_app` is denied `INSERT`, `UPDATE`, and `DELETE` (`42501`).
- **`social_auto_dm_opt_out(uuid, uuid, text)` validation & idempotency:**
  - Denies `EXECUTE` to `harvest_app` (`42501`) and `PUBLIC`.
  - Rejects invalid hashes (`"not-a-hash"`, non-hex, short, uppercase, `null`) with `invalid auto-dm opt-out`.
  - Verifies `ON CONFLICT DO NOTHING` idempotency (`true` on first insert, `false` on repeat).
- **Two-connection concurrency (`social_auto_dm_opt_out` vs `social_auto_dm_begin`):**
  - Uses two separate `pg.Client` connections against `f.workerURL`.
  - Connection A holds advisory lock `713` inside an uncommitted `social_auto_dm_opt_out` transaction.
  - Connection B invokes `social_auto_dm_begin` and is observed in `pg_stat_activity` waiting on `Lock` / `advisory`.
  - After Connection A commits, Connection B unblocks and returns `'suppressed'`.

### `tests/integration/ads-server.test.ts` — Migration `drizzle/0434_managed_ads_inflight_quota.sql`

- **`ministry_plan_count_read` tenant scoping on `ads_launch_requests`:**
  - Runs as the non-superuser migration owner role with `app.ministry_plan_count = 'on'`.
  - Confirms `app.tenant_id = p.tenant` returns only that tenant's rows (not `p.other`'s), and empty `app.tenant_id` returns `[]`.
- **`managedAds` in-flight counting without double-counting:**
  - Confirms unlinked `launching` (`campaign`) and `ambiguous` (`boost` without `existingAdSetId`) rows each count once toward `managedAds`.
  - Confirms `boost` with `existingAdSetId`, `add_ad`, and `draft`/`failed`/`cancelled` rows do not count.
  - Confirms linking `result_campaign_id` to an active campaign stops double-counting (`3` before linking → `2` after linking: 1 active campaign + 1 unlinked ambiguous boost).
  - Confirms archiving the linked campaign drops it from `ads_campaigns` while the still-`launching` request counts once (`2` total).
- **Two concurrent launch claims at `limit - 1`:**
  - Seeds Starter plan (`managedAds` limit `10`) with `9` active campaigns and `HARVEST_PLAN_ENFORCEMENT=enforced`.
  - Runs two `launchRequest` calls concurrently on two separate `pg.Pool` connections (`dbA`, `dbB`).
  - Confirms exactly 1 fulfills (`status: "launched"`), exactly 1 rejects, and the fake provider receives exactly 1 `launch` call.

> **Defect discovered during real-Postgres verification (outside Track C scope — follow-up recommended):**
> `withAds` in [`src/server/ads/access.ts`](../../src/server/ads/access.ts#L29-L33) catches *every* `AccessError` with `status === 403` and replaces it with `404 Ministry unavailable.`. That masks `checkCapacity`'s `403 { reason: "plan_limit", meter: "managedAds", limit: 10, used: 10 }` refusal during launch claims. Follow-up should allow `plan_limit` / `plan_feature` refusals through while preserving neutral `404` for unauthorized access.

---

## 2. Staging Migration Status Check (`0428–0434`)

Run against the **staging** database before launch cut-over (read-only):

```sql
-- Overall migration count and latest timestamp
SELECT count(*), max(created_at)
FROM drizzle.__drizzle_migrations;

-- Verify the latest applied entries cover 0428–0434
SELECT id, hash, created_at
FROM drizzle.__drizzle_migrations
ORDER BY created_at DESC
LIMIT 10;

-- Spot-check 0433 and 0434 objects exist and RLS is forced
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class
WHERE oid IN ('public.social_auto_dm_opt_outs'::regclass, 'public.ads_launch_requests'::regclass);

SELECT tablename, policyname, cmd, roles, qual
FROM pg_policies
WHERE tablename IN ('social_auto_dm_opt_outs', 'ads_launch_requests')
  AND policyname IN ('social_auto_dm_opt_outs_admin', 'auto_dm_worker', 'ministry_plan_count_read');
```

Expected: `0428–0434` all applied cleanly on staging before any production migration approval.

---

## 3. Read-Only PR Assessments (`#1120`, `#1123`, `#1189`)

### PR #1120 — `claude/done-twice-3` (draft, built on `#1107` / `#1113`)

- **Title:** *Done twice (A5–A9, C1): mail, community posts and stream comments go once; a lost schedule is shown*
- **`#1107` `request_repeats` RLS change (in `drizzle/0429_request_repeats.sql` on that branch):**
  - Policy `request_repeats_own` uses:
    ```sql
    USING (
      user_id = nullif(current_setting('app.user_id', true), '')
      AND tenant_id = coalesce(nullif(current_setting('app.tenant_id', true), '')::uuid, tenant_id)
    )
    ```
  - When `app.tenant_id` is unset (community member posting/commenting/praying without ministry scope), a user can still read/insert/update only their *own* `user_id` rows. When `app.tenant_id` is set, it is pinned to that ministry.
  - Note: `#1107`'s `0429_request_repeats.sql` collides with `main`'s `0429_event_rsvp_checkin_idempotency.sql` and must be renumbered before merge.
- **Needed before live outbound email?**
  - **No as a hard blocker** for Harvest's Resend/newsletter pipeline (newsletter scheduling already uses server-side idempotency; A5 mail targets office provider demo mailbox only, and a real office mail provider must honour the send id separately).
  - **Recommended before real office-mail sending or public community launch**, once rebased and renumbered after `0434`.

### PR #1123 — `claude/cleanup-schedule` (draft)

- **Title:** *One clean-up schedule that really runs (off until the founder says yes)*
- **Migration `0442_cleanup_schedule.sql` renumbering:**
  - `0442` is a placeholder number; `main` ends at `0434_managed_ads_inflight_quota.sql`. Also includes `0433_report_and_prayer_retention.sql` which **collides** with `main`'s `0433_auto_dm_opt_out.sql`. Both must be renumbered sequentially after `0434` on rebase.
- **`request_repeats_clear()` RLS gap:**
  - PR #1123 explicitly flags that calling `request_repeats_clear()` from cleanup deletes nothing against `#1107`'s `request_repeats` table unless an owner policy and `harvest_worker` grant exist. Note that in `#1120`'s updated `0429_request_repeats.sql`, `request_repeats_clearing` owner policy *was* added, but `EXECUTE` is still granted only to `harvest_app` (not `harvest_worker`). Needs alignment when `#1107`/`#1120` and `#1123` converge.
- **`external_webhook_events` trigger exception:**
  - Replaces statement-level `webhook_audit_append_only` with row-level `webhook_audit_content_only` (`BEFORE UPDATE`) plus statement-level `BEFORE DELETE OR TRUNCATE`.
  - Allows `UPDATE` *only* when `app.cleanup = 'on'`, `current_user` equals the owner of `public.erase_contact(uuid,uuid)`, `NEW.raw_body = ''`, `NEW.payload = '{}'::jsonb`, and all other columns are unchanged (`to_jsonb(NEW) - 'raw_body' - 'payload' = to_jsonb(OLD) - 'raw_body' - 'payload'`).
  - Design is narrow and preserves replay/dedup hashes and audit ids while still blocking deletes/truncates and arbitrary mutations.
- **Needed before real-data beta?**
  - **Yes** (either this consolidated PR or equivalent cleanup tasks), because privacy/retention commitments (30-day raw webhook bodies, unconfirmed sign-ups, 90-day bio messages and import cells, deleted files) must actually execute once real people's data is stored. Note: `CLEANUP_ENABLED` stays `false` until explicit founder sign-off.

### PR #1189 — `docs/marketing-conversion-monetization-2026-12-28` (draft, docs-only)

- **Title:** *Docs: marketing positioning, conversion, paywalls, add-on bundles and affiliate program*
- **Separation:** Stays strictly separate from Wave 4 engineering/security work (modifies only `docs/prd/website-to-app-pricing-journey.md`).
- **Pricing reference check against [`src/lib/plan-catalog.ts`](../../src/lib/plan-catalog.ts):**
  - Partner commission math in §12 matches `planCatalog` list prices exactly:
    - **Starter** (\$19/mo = `1_900` cents, \$204/yr = `20_400` cents): 30% = \$5.70, 15% = \$2.85, monthly year-1 = \$51.30, annual 22.5% = \$45.90.
    - **Pro** (\$49/mo = `4_900` cents, \$528/yr = `52_800` cents): 30% = \$14.70, 15% = \$7.35, monthly year-1 = \$132.30, annual 22.5% = \$118.80.
    - **Max** (`organization`, \$99/mo = `9_900` cents, \$1,068/yr = `106_800` cents): 30% = \$29.70, 15% = \$14.85, monthly year-1 = \$267.30, annual 22.5% = \$240.30.
  - Connection add-on list price (\$8 = `800` cents in `planExtras`) is cited accurately; the \$4 example is explicitly marked illustrative and *not* approved pricing.
  - Free beta is not blocked by PR #1189.

---

## 4. Verification Results

- `npx eslint tests/integration/social-auto-dm.test.ts tests/integration/ads-server.test.ts` — **PASS** (exit 0).
- `NODE_OPTIONS=--max-old-space-size=8192 npx tsc --noEmit` — **PASS** (exit 0).
- `npx vitest run tests/integration/social-auto-dm.test.ts --reporter=verbose` (embedded Postgres) — **PASS** (19/19, including 3 new `0433` tests: forced RLS & grants, hash validation & idempotency, two-connection advisory lock `713` serialization).
- `npx vitest run tests/integration/ads-server.test.ts -t 0434 --reporter=verbose` (embedded Postgres) — **PASS** (3/3 new `0434` tests; the 17 existing `ads-server.test.ts` tests also passed in the initial run before the fixture fix for the 3 new tests).
- CI `migrations and RLS` remains the authoritative merge gate.
