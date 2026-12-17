# Launch strategy — design reference

[Launch PRD](../../prd/launch-strategy-prioritization.md) · [Consolidated execution plan](../../plans/launch-strategy-prioritization.md) · [Interactive TypeScript reference](./launch-strategy-reference.tsx)

## Local review

In a disposable checkout, configure the usual development environment and create an uncommitted local route at `src/app/launch-strategy-review/page.tsx`:

```tsx
import LaunchStrategyReference from "../../../docs/design/launch-strategy/launch-strategy-reference";

export default function Page() {
  return <LaunchStrategyReference />;
}
```

Run `npm run dev`, open `/launch-strategy-review`, choose Phone or Desktop. Remove the temporary route afterward. Verify light/dark, narrow phones and desktop; use existing approved components and theme. No production route is part of this design.

## Coverage

| Gallery | Review |
|---|---|
| Priorities | P0–P3 proposed depth, not de-scoping approved commitments |
| Phases | Six gated release phases and cumulative cohort sizes |
| Readiness | Interactive sample checklist, not evidence or approval |
| Feedback | Beta menu, severity and safe diagnostic guidance |
| Pilot tasks | Seven persona assignments and simulated completion |
| Dashboard | Fictional aggregate founder metrics and weekly activity |
| Acquisition | First-100 strategy and adjustable funnel calculator |
| Economics | Adjustable active count, conversion and cost model |
| Growth | Organic distribution loop and proposed marketing positioning |
| Execution | Four lanes, dependency graph, environments, founder allocation and milestones |

## Calculator checks for reviewers

With 600 prospects, 25% signup, 67% activation and 65% retention: 150 signed, 100.5 activated in expectation, 65.325 retained, 3.26625 paying in expectation at 5%; rounded display, 919 prospects expected for 100. With 100 active ministries, 5% paid, $0.50 free direct cost, $8 paid direct cost and $500 overhead, monthly revenue $152.50, expenses $587.50, contribution -$435. With 1,000 active at same assumptions, $1,525 revenue, $1,375 expenses, +$150 contribution. These are assumptions, not measurements. Validate arithmetic and actual cost/retention data before relying on model.

## Limitations and handoff

The reference has not been compiled or visually tested by the author. All state local, dashboard values fictional; no telemetry, support submission, real user invitation, billing, provider calls, acquisition action, approval or deployment. The checkboxes do not certify readiness. Numerical thresholds and prices require review and validation. Read current launch contract, HC-02 register, actual source/open PRs and existing acceptance records. The consolidated plan is a dependency and evidence framework, not completed source audit or dated delivery estimate. Resolve overlapping PRDs before building. Keep free public release, commercial activation and infrastructure cutover separate. No new implementation or activation authorized by these design files.
