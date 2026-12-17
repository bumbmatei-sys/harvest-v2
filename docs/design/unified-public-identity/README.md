# Unified public identity — design reference

[Complete PRD](../../prd/unified-public-identity.md) · [Interactive React/TypeScript reference](./public-identity-reference.tsx)

## Local preview

In a disposable checkout, configure the usual development environment and create an uncommitted route at `src/app/public-identity-review/page.tsx`:

```tsx
import UnifiedPublicIdentityReference from "../../../docs/design/unified-public-identity/public-identity-reference";

export default function Page() {
  return <UnifiedPublicIdentityReference />;
}
```

Run `npm run dev`, open `/public-identity-review`, select Phone or Desktop. Remove the temporary route after review. Use existing theme setup; verify narrow phones, desktop and light/dark. The prototype uses existing shadcn Button/Card/Input and Lucide icons; production must use approved shared components, editor and renderer.

## Coverage

| Gallery | Review |
|---|---|
| Presentations | Link in bio, standard profile and website; edit identity name/bio/mission, switch draft/published view and explicitly publish local snapshot |
| Dynamic resource visibility | Toggle fictional course availability; profile and link-in-bio examples stop showing unavailable courses |
| Block builder | Add/remove/reorder sample blocks and inspect ordered block summaries |
| Presets | Church, missionary, evangelist, creator, nonprofit, minister |
| Pages | Publish → Pages management concept; public identity, link-in-bio and website open corresponding preview; storefront and giving actions simulated |
| Visibility | Draft / Unlisted / Public and separate Discover opt-in example |
| Ownership | Person-owned minister profile versus workspace-owned public identity |
| Growth | Optional organic public profile to personal account participation loop |

**Limitations:** Local synthetic state only, no persistence, real public publishing, actual block editing/rendering pipeline, DNS, domain registration, authentication, permissions, payments, contact sending, analytics, routing or verification. Block summaries and presentation mockups are separate; visibility controls do not enforce publication or alter the presentation gallery. The prototype does not implement a production website editor, live dynamic content or shared service. It has not been compiled or visually tested by the author. All public URL examples and plan allowances require review.

## Builder handoff

Audit current public routes, public schemas, identity/brand fields, link-in-bio and approved editor components; coordinate #568 and #586–590. Preserve specialized editors and existing public links; reuse canonical domain records and shared public projections. Confirm URL strategy, block schema, free basic link-in-bio limits, custom-domain verification, publishing permissions, visibility and directory review before implementation. Never publish private data through blocks, caches or previews. Review entitlement and feature readiness, legal/provider gates, security, accessibility, responsive screenshots, performance, RLS/integration/E2E tests, and existing kit provenance. No migration, payment activation, deployment or domain change authorized by this design PR.
