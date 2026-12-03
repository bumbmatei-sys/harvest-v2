# Studio Admin audit: kit item approval list

1 Dec 2026. Approval request under the kit item gate (CLAUDE.md, 16 Nov). **Approved by the founder on 1 Dec 2026** ("I approve the list").

Registry retrieved 1 Dec 2026. **Free** items load in this task. **Paid** items are refused here (no key), so paid rows can be approved now but built only once paid access works. Preview links were checked: each category page returns 200 and its anchor is present. The component pages (accordion, rich text editor) have no per-item anchor, so their link is the page.

"Already in Harvest" means the item was approved and adopted earlier, so the fix reuses the Harvest component built from it.

## Part 1. Small fixes (one PR)

| Screen | Kit item | Free / paid | Preview | Used for | Alternatives | Harvest part reused |
| --- | --- | --- | --- | --- | --- | --- |
| Every screen: menu cut off at 1440×900 | `dashboard-shell8` (already in Harvest) | paid, adopted | https://shadcnuikit.com/blocks/dashboard-ui/dashboard-shell#dashboard-shell-8 | Scrolling menu with a clear divider above the account row, so the last group is never hidden | `dashboard-shell1` (paid) | `AppShell`, `Sidebar` |
| Every screen: account row shows email | none new | n/a | n/a | Show the person's name and initials, email only in the menu | n/a | `AppShell` account row, `UserAvatar` |
| Events, Appearance, Communities, Your ministries: stray icon above the title | none new | n/a | n/a | Remove the icon | n/a | page headers |
| Calendar and Mail connect | `empty-state15` (already in Harvest) | paid, adopted | https://shadcnuikit.com/blocks/dashboard-ui/empty-state#empty-state-15 | Full-width connect state with two provider buttons showing logo marks and plain "Connect" text | `list-block8` integrations directory (paid, needs access) | `EmptyState`, `ProviderLogo`, connect flow |
| Calendar and Mail connect: legal paragraph | `accordion1` (approved, not used) | free | https://shadcnuikit.com/components/accordion | Not built: the Office acceptance record requires the full notice on screen before the provider choice, so the notice stays visible above the buttons as a small note | `onboarding-screen9` (paid) | `Accordion` |
| Appearance | `switch-card1` (already in Harvest) | paid, adopted | https://shadcnuikit.com/examples/switch/cards#cards-1 | Both themes (Harvest, Studio) as choice cards, each with a real mini preview (button, badge, card in that theme); copy fixed | `form-layout19` (paid), `theme-switcher2` (paid) | `AppearanceForm`, `Card`, `Button`, `Badge` |
| Doc editor and blog editor on phone | `rich-text-editor1` | free | https://shadcnuikit.com/components/rich-text-editor | Toolbar groups that fit the screen: main buttons stay, the rest go into a "More" menu; title grows to more lines instead of clipping | `rich-text-editor12` (free) | `EditorToolbar`, `DocEditorSurface`, `EditorShell` |
| Blog editor | none new | n/a | n/a | "Publish" label visible on phone; title lined up with the body on desktop | n/a | `EditorShell`, `StickySaveBar` |
| Link in bio on phone | none new | n/a | n/a | The Link in bio switches, radios and checkboxes get a 44px tap area below 1024px (`src/lib/tap-area.ts`, used only where each control has its own 44px row) | n/a | `ui/switch`, `ui/radio-group`, `ui/checkbox`, `CopyButton` |
| Events list | `empty-state15` (already in Harvest) | paid, adopted | https://shadcnuikit.com/blocks/dashboard-ui/empty-state#empty-state-15 | One empty state with a "New event" action with a solid card and a line saying the list covers the next 14 weeks (the seeded campaign event is in May 2027, beyond that window; Month view shows it) | n/a | `EmptyState`, `EventsBoard` |
| Social inbox | none new | n/a | n/a | Folders only in the side menu (sheet on phone); duplicate tab row removed | n/a | `InboxFrame`, inbox filters |

Not changed: the default colours stay the Harvest gold palette you chose on 25 Nov.

Still missing: about 10 of the 18 small-fix screens. They're in the audit table, which is on the machine where the audit ran, not in the repo.

## Part 2. Home and campaign page rebuilds (build after paid access works)

Data comes only from the Home and campaign data server already merged (#355). Small numbers stay hidden as they are now.

| Screen | Kit item | Free / paid | Preview | Used for | Alternatives | Harvest part reused |
| --- | --- | --- | --- | --- | --- | --- |
| Ministry Home (new page at the ministry's own address) | `dashboards-block9` | paid | https://shadcnuikit.com/blocks/application-ui/dashboards#dashboards-9 | Page layout: KPI row, charts, task list | `dashboards-block5`, `dashboards-block14` (paid) | `AppShell`, `EmptyState` |
| Home KPI row | `kpi-card1` | paid | https://shadcnuikit.com/blocks/dashboard-ui/kpi-cards#kpi-cards-1 | People added, giving raised, new community members, upcoming events | `stat-card1` (free) | `StatusBadge` |
| Home people and giving over time | `chart9` | paid | https://shadcnuikit.com/blocks/dashboard-ui/charts#charts-9 | Area chart with 7/30/90-day toggle | `chart26` (paid) | `ui/chart` |
| Home tasks | `todo-app6` (already in Harvest) | paid, adopted | https://shadcnuikit.com/blocks/application-ui/todo-app#todo-app-6 | CRM and campaign tasks due | `list-block28` (paid) | existing task list |
| Campaign page | `dashboards-block5` | paid | https://shadcnuikit.com/blocks/application-ui/dashboards#dashboards-5 | Project-style dashboard: summary cards, progress chart, team and reminders | `dashboards-block19` (paid) | campaign page sections |
| Campaign funding and budget | `stat-card12`, `stat-card17` (already in Harvest) | paid, adopted | https://shadcnuikit.com/blocks/dashboard-ui/stat-cards#stat-cards-12 | Goal progress bar; planned vs spent | `kpi-card4` (paid) | fundraising card, budget card |
| Campaign sign-ups over time | `chart7` | paid | https://shadcnuikit.com/blocks/dashboard-ui/charts#charts-7 | Event sign-ups with a date range | `chart9` (paid) | `ui/chart` |
| Communities owner list | `list-block22` | paid | https://shadcnuikit.com/blocks/dashboard-ui/list#list-22 | Card grid with Published / Draft / Archived tabs and counts, search, row menu | `list-block24` (paid) | `EmptyState`, `StatusBadge` |
