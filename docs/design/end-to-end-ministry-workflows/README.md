# End-to-end ministry workflows — design reference

[Master PRD](../../prd/end-to-end-ministry-workflows.md) · [Implementation plan](../../plans/end-to-end-ministry-workflows.md) · [Interactive React/TypeScript reference](./workflow-reference.tsx)

## Local preview

In a disposable checkout, configure the usual development environment and create an uncommitted route at `src/app/workflows-review/page.tsx`:

```tsx
import WorkflowReference from "../../../docs/design/end-to-end-ministry-workflows/workflow-reference";

export default function Page() {
  return <WorkflowReference />;
}
```

Run `npm run dev`, open `/workflows-review`, select Phone or Desktop. Remove the temporary route after review. Use existing theme setup and verify narrow phones, desktop and light/dark. Prototype uses existing shadcn Button/Card and Lucide icons, not a production shell. Follow approved UI kit rules during implementation.

## Coverage

| Gallery | Review |
|---|---|
| Journeys | Evangelist eight-stage crusade, church recurring services and visitor milestone example, missionary trip/partner/update, creator content/course, nonprofit project, personal believer, minister inquiry |
| Follow-up | Consent-aware response → restricted case → counselor → optional referral → voluntary discipleship |
| Shared records | Same task ID/status across Project, Home and Calendar; same expense fixture in Project/Finance; shared context matrix |
| Actions | Contact, event, article, donation and minister next-action menus |
| Templates | Select preset and optional components, preview draft manifest |
| Automations | Six trigger/step examples, simulated approval/dry run |
| Handoffs | Example case status, accountable owner and recovery |
| Architecture | Shared domain services, identity/permission/consent/quotas/audit and universal lifecycle |

All names/figures are fictional. Local state only; no backend, actual routing, data persistence, authorization, consent records, live event collection, invitations, messaging, payments, provider calls, workflow execution or production changes. Stage switching is not a real project state machine. Example cards summarize domain editors, not replacements for them. The reference has not been compiled or visually tested by the author.

## Builder handoff

The implementation plan contains the concrete source-backed service anchors, initiative identity decision, initial vertical slice, safe migration strategy, event/command design contracts, contextual/template implementation and ordered PR slices with acceptance gates. Begin with the existing task/event/ledger services and synthetic shared-record flow. Resolve #571 and #586–591, actual source inventory, permissions and schema migration before any production change. No live collection/sending, billing, referral or activation implied. Existing HC-02 policies were approved November 27, 2026; activation remains off. Review current policy pack and legal/security requirements. Do not copy sensitive response details into tasks or job payloads. Treat the PRD as a master acceptance contract, not launch-scope expansion. Independent review, exact-head green CI and separately approved migration/deployment remain necessary.
