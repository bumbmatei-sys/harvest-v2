# AI-1c usage limits (durable reservations)

Builds the persistence and enforcement around the policy library in `src/lib/ai/budget-policy.ts` ([groundwork](ai-1c-budget-policy.md)). Server only, behind the default-off `HARVEST_ASSISTANT` gate. Nothing calls a live model.

## What is built

- **Table `ai_usage_reservations`** (migration `0171_ai_usage_reservations`; renumber again at merge if main has moved). One content-free row per run attempt: run ID, attempt, the estimate, the model price, tool-step allowance, reserved and charged totals, and timestamps. No prompt, answer or tool data. Linked to the ministry membership, not the conversation, so deleting a conversation keeps its spend. When a person leaves the ministry, the link to them is cleared (`owner_id` becomes null): their spend stays in the ministry's month without identifying them, so removing and re-adding someone cannot free the monthly cap. Their daily total does start again if they are re-added the same day.
- **No counters to reset.** Daily per-person and monthly per-ministry totals are sums over these rows: the reserved amount while held, the charged amount once settled. The app role can insert and settle rows but never delete them.
- **Database clock and forward-only moves.** A trigger sets `reserved_at` from the database clock and settlement and slot-release times from `clock_timestamp()`. Estimates, prices and identity never change. A row moves `held` to `settled` once; tool steps are taken one at a time while held; a slot is released once. CHECK constraints require the reserved and charged totals to equal the library's rounding (whole tokens, cost rounded up once to the next micro-USD, by exact integer division), and an `expired_unknown` charge to equal the reservation and come at least 24 hours after it.
- **Service `src/server/ai/usage.ts`.**
  - `reserveAssistantUsage` takes a per-ministry transaction lock, reads the person's UTC day and the ministry's UTC month from the rows, counts active slots, evaluates the policy and inserts the reservation. A retry of the same run and attempt returns the existing reservation and counts nothing again, even with different estimates (the first reservation stands).
  - `settleAssistantUsage` settles exactly once. Reported usage is charged in full, even above the reservation. Unknown usage stays held, then is charged at the reserved amount 24 hours after the reservation (`settleExpiredAssistantUsage` does the bookkeeping; totals already count it).
  - `releaseAssistantSlot` frees the concurrency slot when a run ends, even while usage is pending. A slot that is never released stops counting after 15 minutes, so a crashed run cannot block the ministry. Active slots are counted across month boundaries.
  - `allocateAssistantToolStep` takes the next tool step against the reserved allowance.
- **Hard stop.** Every cap in `ASSISTANT_USAGE_POLICY` must be set; an incomplete policy throws instead of running unlimited. The values are placeholders until the founder sets AI-0 budgets: 32,000 input and 4,096 output tokens and $0.25 per request, 400,000 tokens and $2 per person per day, 10,000,000 tokens and $50 per ministry per month, 4 concurrent runs per ministry, 8 tool steps per run.
- **Who sees what.** `GET /api/workspaces/:tenantId/assistant/usage` (owners and admins only, neutral 404 otherwise or while the gate is off, `private, no-store`). Each person sees their own spend today against the daily cap. Only owners also see the ministry's monthly total against its cap. No one sees another person's usage or any run detail. In PostgreSQL, owners and admins can read the ministry's content-free rows (needed to check the monthly cap), so an admin with raw database access could see per-run amounts; the app never returns them. A person can insert and settle only their own rows, and can still settle and release them after being demoted.

## Tests

`tests/integration/ai-usage-limits.test.ts` (14 tests, real PostgreSQL with the restricted app and worker roles and Better Auth sessions): reservation with the database clock and idempotent retry; daily and monthly caps across people and ministries, by tokens and by cost; oversized requests and an incomplete policy; concurrency slots, release and stale-slot expiry; 8 concurrent reservations against a cap that fits 3 (exactly 3 pass); settlement once, overruns charged in full; unknown usage held then charged after 24 hours; tool-step allowance; trigger, CHECK, RLS and grant refusals (no delete, no estimate or clock changes, no skipped tool steps, no early `expired_unknown`, no other person's rows, members and outsiders see nothing, the worker role has no access); the usage endpoint's owner and admin views; a leaver's spend kept in the ministry month without their identity; yesterday left out of today's total; settlement after demotion; a retry with different estimates.

## Not built here

- Wiring into a run. AI-1d reserves before a run starts and settles when it ends.
- Real provider prices and budgets (AI-0 founder decisions). The fake model is priced at zero.
- A retention job for old settled rows. Rows are content-free and erased with the membership; a retention period needs a founder decision.
- Any screen. Usage display belongs to the AI-2 kit approval gate.
