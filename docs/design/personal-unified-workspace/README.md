# Unified personal experience — interactive reference

[Personal PRD](../../prd/personal-unified-workspace.md) · [React/TypeScript mockup](./personal-reference.tsx) · [Mobile ministry #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586) · [Desktop ministry #587](https://github.com/bumbmatei-sys/harvest-v2/pull/587)

## Preview locally
In a disposable local checkout, configure the usual development environment and create an uncommitted route at `src/app/personal-unified-review/page.tsx`:

```tsx
import UnifiedPersonalReference from "../../../../docs/design/personal-unified-workspace/personal-reference";

export default function Page() {
  return <UnifiedPersonalReference />;
}
```

Run `npm run dev`, open `/personal-unified-review`, and select Phone or Desktop. Review at 360/390/398/430px and 1280/1440/1920px with existing light/dark theme setup. Remove temporary route afterward. Existing shadcn Button/Card/Input/Badge and semantic tokens are used; production must use existing approved shell, filter, dialog, list, reader, map-provider and other shared systems after review. No production routes are changed.

## Coverage
| Discussion mockup | How to inspect |
|---|---|
| Five personal destinations | App → phone bottom tabs or desktop rail; contextual section pills |
| Home daily journey | Scripture, continue learning, community shortcuts, next event, find a church |
| Connect | Joined communities, messages and upcoming/past events |
| Community workspace | Open Discipleship → Discussion, Chat, Classroom, Events, Members, Resources |
| Discover marketplace | For you, community/course/event/resource categories and directory shortcuts |
| Library and private notes | Learning, Notes, Resources (offline filter), Saved; add a source-linked note |
| Bible | Read, Plans, Saved; verse highlight/bookmark/note actions |
| Church directory | Discover → Churches; nearest-first fictional list, map pins, radius/tradition/language/verification filters, manual area, location-denial example, Map/List/Split |
| Church profile | Select pin or Open profile; venue, service times, language, claimed status, save, directions/contact/report/claim previews |
| Ministers directory | Discover → Ministers; role/region/availability/language/travel filters, personal/church audience toggle, profile and private shortlist |
| Service inquiry | Switch to Church workspace → View profile → Invite to serve; enter dates/details and preview; simulate recipient acceptance/decline |
| Minister opt-in | Manage my minister profile; visibility, availability, preview/pause |
| Personal desktop | Desktop switch, compact rail and church map/list split |
| Outreach-to-discipleship | Discipleship journey gallery |
| Church-to-minister | Service journey gallery |
| Shared ecosystem | Architecture gallery |

**Limitations:** Schematic map, fixed fictional distances and venue data, simulated zoom counter, no geolocation, real maps, live geocoding or provider. Manual area does not change fixture distances. No actual messaging, authentication, verification, search service, persistence, payments, production permissions or real invitations. Some focused pages use generic preview details. No real data or spiritual rankings. Prototype demonstrates flows, not a fully functioning application; existing UI design and accessibility gates still apply. Local compilation, rendering, screenshots and CI have not been verified by author.

## Builder handoff
- Coordinate #586/#587; inspect existing freeTabs/freeRail, Discover and HC-18 church-referral contracts before changes. No duplicate data/service/roster or account model. Do not equate public church search with referrals.
- Confirm directory types and entry points; church listing claims/venue geocode, moderation and coverage, minister visibility/availability and authorized inquiry; map/geocoder/provider selection and license review are separate decisions.
- Privacy and safeguarding: no exact user GPS retained, no minister home coordinates, no private notes or religious response data exposed, no automatic church CRM import, no unsolicited bulk invitations. Test consent, revocation, role and tenant isolation.
- Review approved component sources and provider costs/terms; run typecheck/lint/unit/RLS/e2e, responsive and theme screenshots, accessibility and performance benchmarks. No actual activation authorized by this PR.
