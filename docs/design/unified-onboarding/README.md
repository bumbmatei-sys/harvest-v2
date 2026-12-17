# Unified onboarding design reference

[PRD](../../prd/unified-onboarding.md) · [Interactive React/TypeScript reference](./onboarding-reference.tsx)

In a disposable checkout, configure the usual development environment and create an uncommitted local route at `src/app/onboarding-review/page.tsx`:

```tsx
import OnboardingReference from "../../../docs/design/unified-onboarding/onboarding-reference";

export default function Page() {
  return <OnboardingReference />;
}
```

Run `npm run dev`, open `/onboarding-review`, select Phone or Desktop. Remove the local route after review. Use existing theme setup; verify narrow phones, desktop and light/dark. The prototype uses existing shadcn Button/Card/Input and Lucide icons, not production shell or a newly approved component kit.

## Coverage
- Wizard: personal/ministry choice, six ministry types, name validation, free plan, optional goals, back/skip/restart and confirmation preview.
- Home presets: switch persona, sample zero widgets, simulated checklist completion, dismiss/restore.
- First action: illustrative outreach template with one free active project slot; other goal editors are specified by PRD, not implemented in the reference.
- Entry paths: QR, community/course access, team/service invites, church directory and independent registration.
- Empty states: CRM and project primary/secondary action previews.
- First week: optional milestones and persona-specific activation metrics.

No authentication, account/workspace creation, real invitations, data persistence, payments, analytics, route navigation or provider integration. Resume/idempotency and security requirements are specified in the PRD; mock state is local only. The reference has not been compiled or visually tested by author. Review actual existing audience enum, signup routes, role/plan/readiness gates, shared wizard and kit provenance before implementation. Coordinate #586–589; no duplicate identity or domain services. Independent review, exact-head green CI and separate activation approval remain required.
