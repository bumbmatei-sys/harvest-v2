# Unified mobile workspace — interactive design references

[Mobile PRD](../../prd/mobile-unified-workspace.md) · [React/TypeScript reference](./mobile-reference.tsx)

**Scope:** Mobile ministry workspace only. This is a review-only component, not a production route or implementation. All records and figures are fictional examples. The layouts illustrate the founder's chat discussion; they do not establish pixel-perfect styling, actual staging metrics, or approval of new kit items.

## Open the preview locally

From a local checkout of this PR, install dependencies and configure the normal development environment per the repository README. In a disposable local-only route (do not commit it), create `src/app/mobile-unified-review/page.tsx` with:

```tsx
import UnifiedMobileReference from "../../../../docs/design/mobile-unified-workspace/mobile-reference";

export default function Page() {
  return <UnifiedMobileReference />;
}
```

The example relative import is from the route directory to the repository root; adjust if using a different path. Run `npm run dev` and open `/mobile-unified-review`. Delete the temporary route after review. Use the existing theme picker or development theme setup to inspect light/dark. Preview at 360, 390, 398 and 430px, and on an actual Android phone. The reference uses existing shadcn Button, Card, Input, Badge, Lucide icons and semantic Tailwind tokens. Production implementation must reuse approved shell, ChipRow/SwipeTabs, editor, list/detail, board and other shared systems; these illustrative compositions are not replacements for them.

## Interactive review guide

| Discussion mockup | Where in the reference | What can be tried |
|---|---|---|
| Five bottom destinations / two layers | App | Tap Home, Connect, Inbox, Publish, Manage; switch top sections and return to last section |
| Actual working surfaces instead of feature launchers | App | All sections: lists, searches, filters, sample detail views; Finance overview and Publishing analytics |
| Home command center, global calendar and activity | Home | Attention items, agenda, shared tasks, recent records and role metrics |
| Connect overview and unified contact | Connect → People | Filter by relationship, open Maria's profile, see timeline and contextual create |
| Project template gallery | Connect → Projects → + | Choose blank/crusade/mission/fundraising/conference/church/content/discipleship/local outreach; local draft preview |
| Tanzania project workspace | Connect → Projects → Tanzania | Overview, Tasks, Team, Events, Budget, People, Content, Files |
| Shared task list, Kanban, calendar, table | Project Tasks / Home My tasks | Switch view, tap task to cycle state and see same task state in both screens |
| Progressive disclosure | Disclosure gallery; Blank project | Compare minimal and advanced tools; add optional tools in project overview |
| Communities and Connections | Connect | Browse community and form/QR/follow-up list |
| Unified inbox and convert-anything message | Inbox → conversation | Channel filters and contextual conversion actions; action previews only |
| Unified publishing workflow | Publish | Draft/scheduled/published list, calendar, pages and channel performance |
| Finance and combined income types | Manage → Finance | Transaction filter, illustrative income mix and finance shortcut previews |
| Products/resources and shared files | Manage → Products / Files | Course, membership, coaching, workshop, free/digital resources and files |
| Global/contextual/individual analytics | Analytics gallery / Publish Analytics / record detail | Global metrics sparklines, publishing metrics, project-specific progress; generic detail analytics placeholder |
| Personalized Home dashboards | Role presets gallery | Switch Evangelist, Pastor, Finance, Content manager; toggle Home metrics |
| Universal contextual creation | + from any screen | Search action types; project context, preview actions and project templates |
| Contextual AI | Sparkles from any screen | Inspect context and simulated suggested action |
| Unified automation workflow | Automation gallery / Manage → Automations | Eight-step salvation form example; simulate, no messages sent |
| Workspace templates | Templates gallery | Preview Church, Evangelistic ministry, Missionary, Educator, Nonprofit presets |
| Shared architecture | Architecture gallery | Five destinations → context → shared domain services → infrastructure |
| Current vs proposed navigation, universal interactions | Interactions gallery | Visual layer comparison and interaction contract |
| Priorities | Priorities gallery | Proposed sequencing; not measured scores |

All mockup families are represented either as interactive views or illustrative diagrams/lists; some deep record pages, context conversions, AI, finance subviews and workflow operations are explicitly preview-only. There is no actual persistence, drag-and-drop, gesture engine, live data, or end-to-end migration. The existing app remains unchanged. The gallery is a design reference, not a complete application or visual regression baseline.

## Review checklist before implementation
- Confirm default screens, top section naming, two persistent layers, context-dependent tabs and location of global AI/create.
- Confirm campaign/project identity migration with the owners of #571 and actual staging routes, task ownership, team roster, budget/ledger and case permissions.
- Confirm reachability of existing features, especially ads, livestream, reports, payment settings and the personal entitlement library.
- Confirm privacy/consent model, duplicate identity resolution and offline restrictions.
- Approve existing kit blocks for each actual implementation PR; inspect in day/night and responsive layouts.
- Run lint, typecheck, unit, integration/RLS, e2e and performance tests as appropriate. No tests or screenshots are claimed for this design-only submission. Reference source needs local compile/render verification.
