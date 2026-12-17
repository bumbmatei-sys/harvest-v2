# Data ownership and portability — design reference

[PRD](../../prd/data-ownership-portability.md) · [Implementation plan](../../plans/data-ownership-portability.md) · [React/TypeScript reference](./data-portability-reference.tsx)

In a disposable checkout, configure the usual development environment and create an uncommitted route at `src/app/data-portability-review/page.tsx`:

```tsx
import DataPortabilityReference from "../../../docs/design/data-ownership-portability/data-portability-reference";

export default function Page() {
  return <DataPortabilityReference />;
}
```

Run `npm run dev`, open `/data-portability-review`, choose Phone or Desktop. Remove temporary route afterward. Use the existing theme and approved component rules.

## Galleries

- Migration: choose proposed source platforms, review fictional row counts and prepare preview.
- Mapping: editable suggested fields, dry-run concept.
- Export: category and format selection, preview only.
- Archive: portable ZIP structure and manifest concept.
- Recovery: simulated ordinary trash restoration, backup/version/export distinctions.
- Ownership: simulated owner authorization and recipient acceptance/decline/cancel, independent personal and external account ownership.
- Privacy: personal controls and rights navigation concept.
- Architecture: personal/ministry/shared boundaries, provider-neutral canonical records and organization independence.
- Switch to Harvest: migration marketing concept; only advertise verified adapters.

All fixtures fictional. No actual file upload/import, export artifact, archive, deletion, recovery, ownership change, authentication, payment, integration, invitation or backend. Source names are candidate adapters, not verified compatibility. Mapping/transfer actions simulated, not production permissions or security. Reference has not been compiled or visually tested by author.

## Implementation handoff

Begin with existing CRM import/preview/rollback and permission-aware export, account-deletion blockers and existing transfer route audit, retention jobs and actual Neon/R2 recovery configuration. Use the implementation plan for exact initial vertical slice, safe staging and artifact lifecycle, manifest contract, isolated backup restore, erasure replay, ownership safeguards, ordered delivery and acceptance. Confirm current routes, policy, entitlement and provider capabilities; no live data or destructive changes authorized. Independent review, exact-head CI and separate migration/activation approval remain required.
