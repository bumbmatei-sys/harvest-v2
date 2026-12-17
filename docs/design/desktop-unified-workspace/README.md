# Unified desktop workspace — interactive design references

[Desktop PRD](../../prd/desktop-unified-workspace.md) · [React/TypeScript reference](./desktop-reference.tsx) · [Companion mobile PR #586](https://github.com/bumbmatei-sys/harvest-v2/pull/586)

## Preview locally
This is a desktop ministry design reference, not a production route. Uses existing Harvest shadcn Button/Card/Input/Badge and semantic tokens, Lucide icons, fictional records, client-only state. In a disposable checkout, configure the usual development environment, install dependencies, and create an uncommitted local route `src/app/desktop-unified-review/page.tsx`:

```tsx
import UnifiedDesktopReference from "../../../../docs/design/desktop-unified-workspace/desktop-reference";

export default function Page() {
  return <UnifiedDesktopReference />;
}
```

Run `npm run dev`, open `/desktop-unified-review` on a desktop browser at 1280, 1440 and 1920px. Review light/night using the existing theme setup. Remove the local route after review. The proposed production shell must use the existing floating AppShell, SectionGroup, contextual/editor sidebar and approved shared components; do not copy this isolated reference wholesale. Tablet boundary and phone/personal regressions require production implementation testing.

## Discussion mockup coverage

| Mockup | Where to try it |
|---|---|
| Five-area floating sidebar, collapsed rail, favorites, real working pages | Workspace: sidebar expands/collapses, switches areas/subsections and remembers selected pages; pin from inspector |
| Actual working surfaces | Home Today/My tasks/Calendar/Activity; Connect People/Projects/Communities/Connections; Inbox channel lists; Publish Content/Calendar/Pages/Analytics; Manage Finance/Products/Files/Automations/Reports |
| Desktop split-view inspector | Open Maria Ionescu under Connect → People; inspect overview/activity/details; switch records, close, pin, open full page |
| Tanzania project workspace | Favorite Tanzania 2027 or Projects → record → Open full record; Overview, Tasks, Team, Events, Budget, People, Content, Files |
| Shared task views / desktop power | Project Tasks and Home My tasks: List, Board, Table, Calendar, illustrative Timeline; tap a task to cycle its status, same local state in both views |
| Progressive disclosure | Project Overview → Use simple project layout / Show advanced tools |
| Universal command palette | Click Search or press Ctrl/Cmd+K; type, arrow-select, Enter, Esc; record/navigation commands open a preview, action commands simulate |
| Contextual AI | Sparkles button: right panel with current record context, suggested actions, illustrative prompt/response, no provider |
| Contextual create | Create button with current context, filtered actions; preview only |
| Role dashboard and desktop productivity | Home Today role presets, table/list/board views, search/status filters, checkbox selection, optional density and record tabs in Productivity gallery |
| Optional record tabs | Productivity gallery → Enable optional record tabs; open full records, switch/close tabs |
| Mobile vs desktop capability comparison | Device comparison gallery |
| Shared cross-device architecture | Architecture gallery, common five destinations → domain services → infrastructure |

The reference is deliberately illustrative: no actual server data, drag/drop, persistence, real AI, messaging, bulk updates, permissions enforcement or migrations. Some page detail and actions are simulated. The timeline is not a calculated schedule. Keyboard and panel interactions are prototype-level; production must meet the focus, modal, accessibility, responsive and history contracts in the PRD. No pixel-perfect staging match or new design-system approval is claimed.

## Builder handoff
- Coordinate #586, #571 and current navigation/CRM/settings PRs before implementation. One shared registry and one migration owner; no parallel backend systems.
- Confirm desktop-only scope and flag, default views, sidebar groups, favorites, inspector/AI panel behavior and optional advanced capabilities.
- Check existing AppShell, approved kit blocks, command/dialog, shared list/detail, editor, board/calendar, forms, templates and semantic themes. Record reuse/provenance and get approval for actual UI implementation.
- Verify old route compatibility, role/feature matrix, tenant isolation, consent and mobile/personal regression.
- Run lint/typecheck/unit/RLS/e2e as appropriate, actual desktop preview and day/night screenshots; benchmark interactions and memory. This design submission has not been compiled or rendered locally and makes no test-pass claim.
