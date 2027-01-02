# HARVEST V2 — MASTER UI/UX DESIGN SYSTEM & REUSABLE APPLICATION ARCHITECTURE

**Status:** Implementation Specification
**Priority:** Phase 0 — Before building individual modules
**Objective:** Build one consistent, beautiful, reusable application architecture inspired by Eden.so, using shadcn/ui, 21st.dev, and AI coding agents.

---

## Mandatory architectural rule — reuse is the reason for this work

**The primary purpose of adopting Studio Admin is to implement a reusable Harvest application system, not to reskin independent screens.** Studio Admin supplies the consistent visual reference; Harvest must own the reusable implementation. Every new or redesigned module must compose existing shared primitives, AppShell, page templates, resource-list/detail patterns, creation wizard, EditorShell, form engine, and theme tokens wherever the capability fits.

**Before creating a new dashboard, list, form, wizard, editor, settings page, or inbox view:** inspect the existing component registry and relevant consumers; extend an appropriate shared abstraction rather than cloning a page or building a parallel module-specific implementation. Configure the shared system with typed domain-specific steps, fields, actions, permissions, and state; keep authorization, tenancy, data fetching, persistence, and business workflows in their owning services. **Do not force unrelated workflows into one giant component**: where reuse is inappropriate, document the concrete difference and use smaller composable primitives.

**Enforcement / PR acceptance:** each UI PR must name the shared system(s) reused or introduced, show at least two representative real consumers before declaring a new abstraction universal, identify any deliberate exception and why, and include responsive light/dark and behavior/regression evidence. Reject copy-pasted dashboard shells, duplicated creation flows, hardcoded theme styles, or a separate component library merely to reproduce a Studio Admin screenshot. Preserve existing working logic and avoid speculative abstractions without real consumers.

**Theme boundary:** Studio Admin is the layout and component baseline. Colour comes from the theme registry: Original (the default) and the 12 Harvest Mobile themes (founder decision, 3 Dec 2026). Themes change semantic tokens through the same registry, **not** layouts, widgets, navigation, wizards or editors.

### Default navigation presentation — Floating Sidebar

**Founder-selected Studio Admin preference:** use **Floating** as the default desktop sidebar style throughout Harvest. The sidebar is inset from viewport edges with rounded, separate surface treatment; implement it once in the shared permission-aware AppShell. Retain collapse/expand and mobile off-canvas drawer behavior, accessibility, keyboard focus, workspace switching, and responsive layouts. Other sidebar layouts may remain future user preferences if supported, but Floating is the initial default. This is a visual/layout configuration of the shared shell, not a separate sidebar per module.

## 1. Core Objective

Harvest must function and feel like **one unified application**, even though it contains Social Studio, CRM, AI Chat, communities, courses, coaching, products, newsletters, campaigns, and ministry management.

The goal is to avoid developing individual dashboards, creation forms, editors, onboarding experiences, and settings pages independently.

**Build shared systems once, then configure and extend them across all Harvest modules.**

Every new feature should reuse existing components and patterns unless there is a justified need for something new.

## 2. Technology Stack

- **Frontend:** Next.js, React, TypeScript
- **Base components:** shadcn/ui
- **Styling:** Tailwind CSS
- **Component discovery:** 21st.dev MCP
- **Database:** Neon PostgreSQL
- **Forms:** React Hook Form + Zod
- **Icons:** Lucide
- **Testing:** Playwright, component tests, accessibility tests
- **Development:** Claude Code / Codex

Use high-quality existing libraries for tables, calendars, drag-and-drop, file uploads, editors, and other complex UI interactions.

Do not introduce competing design systems without explicit justification.

## 3. Harvest Design System

### Approved visual baseline and future selectable themes (8 November 2026)

**Studio Admin is the mandatory baseline for the complete authenticated application**, not just dashboards: shell/sidebar/header, navigation, CRM lists and details, settings, tables, analytics, editors, forms, creation wizards, responsive views and Harvest Studio's unified inbox. Match Studio Admin's default semantic colors, surfaces, typography, spacing, borders, radii and light/dark behavior first, adapting its patterns to Harvest's existing shadcn architecture and permission-aware workflows. See [adoption plan](plans/studio-admin-adoption.md).

**Founder-selected optional themes are a committed future product requirement, not discarded design research.** After the Studio Admin baseline is stable, add all **12 named palettes** in [the theme specification](design/theme-candidates.md) as user-selectable options in Harvest's existing theme registry and picker, including appropriate light/dark variants. Preserve Studio Admin as the default. Harvest Gold is also a future optional theme; the founder has not selected it as the default. Theme selection changes tokens, not navigation architecture, component contracts or permissions. No competing per-theme layout systems. Do not claim themes are implemented until actually shipped.



### Themes from Harvest Mobile (founder decision, 3 December 2026)

The final themes are the Harvest Mobile prototype's: **Original** (the mobile palette, the default for new ministries and people) plus Terracotta, Sage Garden, Amber Slate, Emerald, Indigo Mono, Amber Hearth, Darkmatter, Meridian Blue, Linen, Honey Glow, Honey Glow Gold and Taranom Emerald Gold, each in Day and Night, with Day, Night and System as a separate choice. The earlier Harvest (Desert Sun gold, 25 Nov) and Studio themes and the planned Petrol & Ember are dropped; saved choices move to Original. Three themes take Harvest names instead of their source product names (Terracotta = Claude, Emerald = Supabase, Linen = Discord Linen; same colours, founder decision 3 Dec 2026). Sources and normalisation: `docs/ui-sources.md`, "Themes from Harvest Mobile".

**Original primary: Facebook blue, adjusted for AA (founder decision, 3 December 2026).** Facebook blue `#1877F2` adjusted to `#166FE5` for AA: the default theme's main buttons are `#166FE5` with white text in Day and Night (4.73:1): `--primary`, `--action-fill`, `--ring`, `--sidebar-primary` (through `--primary`) and `--chart-1` (Night lifts the series to `#1870E5` for 3:1 on every surface). Text in the primary colour uses the same blue lifted to the link-ink rule (Day `#0F4A99`, Night `#9DC3F4`). Section accents (sage first), success, warning, destructive and the other 12 themes are unchanged. Set in `PRIMARY_FILLS`, `scripts/themes/build-palettes.ts`.

`src/lib/theme-registry.ts` holds the generated values (`npx tsx scripts/generate-themes.ts`). Roles in every theme:

| Role | Token | Rule |
| --- | --- | --- |
| Primary button fill / text / hover | `--action-fill` / `--action-fill-foreground` / `--action-hover` | The source primary, unchanged; its paired text at 4.5:1; hover moves away from the text colour |
| Primary fill (`--primary` / `--primary-foreground`) | `--primary` / `--primary-foreground` | The theme's primary fill and its text; equal to `--brand-color` / `--action-foreground` except where the founder chose a fill (`PRIMARY_FILLS`, `scripts/themes/build-palettes.ts`) |
| Links, selection, focus (`text-primary`, `--ring`) | `--brand-color` / `--action-foreground` | The primary lifted to 5.5:1 on every painted surface (the prototype's link ink); `text-primary` always uses this ink |
| Body and supporting text | `--text-strong`, `--text-muted` | 7:1 and 6:1 on page, card, popover, muted and tinted fills, sidebar, active nav and soft fills |
| Section accents | `--accent-sage`, `--accent-blue`, `--accent-violet`, `--accent-sand`, `--accent-rose` and `-soft` | Sage from the primary, the others from the theme's `chart-2..5`; 5.5:1 ink; soft fills blend the card 9% (Day) or 16% (Night) toward the hue |
| Success, warning, error | `--success`, `--category-*`, `--destructive` | Fixed green, amber and red seeds per mode, lifted to 5.5:1, so their meaning never changes with the theme |

Section accents colour the icons (not the text) of section pills, page pills, the + create menu and the hold menu, cycling sage, blue, violet, sand (`sectionAccent(index)` and `sectionAccentClasses` in `src/lib/navigation.ts`), plus soft fills where the prototype uses them. Rose is for covers only.

### Elevation: one soft shadow (founder decision, 5 December 2026)

Flat surfaces are not the target look. Cards and search boxes carry the same soft lift as the phone filter pill (`src/components/phone-nav/page-pills.tsx`):

- One shared token only, defined once in `src/app/globals.css`: `shadow-soft` = `0 3px 10px` at **12%** of `--shadow-color` (the founder asked for "5% softer" than the pill's original 13%), and `shadow-soft-ring` = the same plus the 1px inner control border. Never inline another shadow value for cards, search boxes or pill bars. Search boxes use the softer `shadow-search` = `0 2px 8px` at **7%** (founder, 11 Dec 2026: "make it softer a bit"), also defined once in `globals.css`; the phone search pill uses the same token.
- Applies to: every card, every search box (search inputs and search input groups), pill bars, the sort select and view toggles on list pages.
- Stays flat: cards nested inside another card or a framed list (no shadow on shadow), plain form inputs, tables, dialogs, the sidebar.
- Dark mode: the same token; it reads faint on dark surfaces by design and must never look muddy.
- Status: app-wide through the shared `Card` and search inputs (#441, un-parked 11 Dec 2026). Do not add `shadow-soft` to a Card by hand; the shared `Card` is flat by itself inside another card, a dialog, a sheet or a popover, any other nested card takes `shadow-none` with the comment "nested card stays flat", and a drag overlay keeps its own stronger drag shadow.

### Open tabs and pages: outline icon on a soft pill (founder decision, 11 December 2026)

Open (selected) phone tabs, section and page pills, every `PillRow` and the free app rail draw the same lucide outline icon as when closed, never filled, solid or soft-filled (the filled treatments of 3 December are withdrawn). The shared `NavIcon` (`src/components/phone-nav/nav-icon.tsx`) only adds 0.25 to the stroke when open, the same for every icon, with no per-icon lists or swaps. The open state is carried by the soft selection pill (`bg-control-selected` with its inset ring, the rail's round button), as in the Eden reference. Details and tests: `docs/ui-sources.md` ("Open-state icons").

### Phone chrome on scroll (founder decision, 12 December 2026)

Below 1024px, in the ministry app and the free app, scrolling the page down slides the bottom tab bar away; scrolling up brings it back. The dock's page-pill row (and the +) is not left floating: it slides down into the space the tab bar left, above the bottom safe area, and back up above the tab bar when it returns, as one movement (the whole dock moves by `--phone-tabs-space`, the tab bar's 44px plus the 8px dock gap, while the tab bar fades out below). The top bar stays. Transform and opacity only, 200ms `cubic-bezier(0.22, 1, 0.36, 1)` (`--chrome-duration`), instant with reduced motion. Desktop is unchanged.

- Rules (`src/lib/scroll-chrome.ts`, unit tested): deltas under 8px (added up from the last change) do nothing; within 4px of the top or the bottom of the page it always shows; it never hides while a dialog or sheet is open, while a field has focus (the virtual keyboard), or while keyboard focus (`:focus-visible`) is inside the chrome (keyboard users tabbing to the bar bring it back; a tab or pill a finger tapped keeps focus across the page change but does not pin the bar); a new page starts with it shown.
- One controller (`src/components/phone-nav/scroll-chrome.ts`), started by `PhoneDock`, follows the page's real scroller: the window in the free app, `#main-content` in the ministry shell, or an element a page marks `data-scroll-chrome-root`. It sets `data-chrome-hidden` on `<html>`; `globals.css` does the movement.
- Content keeps the shown dock's bottom space (`phoneDockPadding`): the bar always shows at the very end of the page, so the last row clears it there, and the padding never changes while scrolling (no jump and no feedback loop with the bottom rule).
- Opt-in for pages (the Bible reader): `data-scroll-chrome="bottom"` on a page's own bottom control (a chapter pill) moves it down and up with the pill row; `data-scroll-chrome="top"` on its top controls slides them up and fades them out with the tab bar. `useScrollChrome()` (exported from `phone-nav.tsx`) returns `{ hidden }` for script and keeps the controller running on a page without a dock. A page style can also target `html[data-chrome-hidden]` below 1024px.
- The community shell's floating bar (`CommunityDock`, `data-community-bar`) behaves the same on every community page (same controller, timing and rules; the window scrolls there). Its own bottom buttons above it, the forum pencil and the chat and message +, are marked `data-scroll-chrome="bottom"` and slide down into its space by `--scroll-chrome-shift` (3.5rem: the 44px bar and its 12px inset, set on `[data-community-dock]`), keeping the space from the screen edge that they had from the bar.
- Specs that scroll to the middle of a page and then use a tab call `revealPhoneTabs` (`tests/e2e/helpers/phone-menu.ts`). Browser check: `tests/e2e/phone-scroll-chrome.spec.ts`.

### Accent and artwork tokens (25 November 2026)

Harvest's palettes are mostly neutral, so a small colour layer lives in the **same registry** (`src/lib/theme-registry.ts`), defined by every palette in light and dark. Components reference only these semantic names, never a fixed colour:

| Token | Use | Value (generated per theme) |
| --- | --- | --- |
| `--accent-primary`, `--accent-primary-soft` | The palette's highlight: wizard step chips, the accent line on the step card, the phone progress bar, the selected card's ring and check | The theme's link colour (`--brand-color`) on its primary soft fill |
| `--accent-support-1..3`, `-soft` | At most three quieter supporting tones, used sparingly | The sage, blue and violet section accents (one accent set for the whole app, founder decision 3 Dec 2026, port plan question 6) |
| `--art-1..5-from`, `-to`, `-glow`, `-ink` | The five artwork families (gradient ends, highlight, line colour) of code-drawn illustrations such as `CampaignTypeArt` | Seeded from the sage, blue, violet, sand and rose section accents |
| `--pic-*` | The illustration system (`<Illustration>`; style "option A", founder 23 Dec 2026, replaces the thin-line pictures with the gold accent): little pieces of the app on a softly coloured tile | The approved reference's hues in every palette; `--pic-card`, `--pic-line`, `--pic-muted`, `--pic-tile` and `--pic-shadow` change in dark |

Drawing rules (`docs/design/reference/drawings/README.md`): white cards with one soft shadow on a tile in the tool's colour (13% in light, 26% in dark), one fainter card behind, text as bars (only "404" is written), red as the accent once or twice, people as neutral round marks with no faces. Decorative (`aria-hidden`), still, ids unique per use.

Rules: colour goes on chips, artwork, progress and highlights, never on large text or page backgrounds. Each accent meets 3:1 against `--surface-card`, `--surface-sunken` and its own soft fill. Each art `-ink` meets 3:1 against its `-to`. `AccentIcon` (`src/components/accent-icon.tsx`) renders the chip; `accentVars()` sets `--accent-current` for a subtree. Status colours (success, attention) are separate tokens.

**Adding a theme:** add its source colours to `scripts/themes/mobile-palettes.json`, run `npx tsx scripts/generate-themes.ts`, add its name under `ThemeNames` and widen `workspace_brand_theme` in a migration. `tests/unit/theme-contract.test.ts` and `tests/unit/theme-palettes.test.ts` then check every palette for completeness and contrast.

Establish a centralized design system covering:

- Color palette, semantic colors, and light/dark themes
- Typography, weights, sizing, and line heights
- Spacing, grids, padding, and margins
- Border radii, shadows, and elevation
- Buttons, inputs, dropdowns, and form controls
- Icons and navigation patterns
- Dialogs, drawers, popovers, and tooltips
- Animations and transitions
- Loading, empty, success, and error states
- Responsive breakpoints
- Accessibility and keyboard navigation

All UI components must use centralized design tokens.

21st.dev components must be adapted to Harvest's established styling and interaction standards.

Create a component showcase so developers and agents can preview reusable components.

## 4. Shared Application Shell

Build one `AppShell` used across every authenticated Harvest module.

Include:

- Collapsible sidebar
- Workspace switcher
- Global search and command palette
- Module navigation and subnavigation
- Contextual page headers and breadcrumbs
- Notifications
- Account and workspace settings
- Global AI assistant entry point
- Mobile navigation
- Permission-aware menus

Modules provide configuration for the shell rather than implementing their own navigation systems.

## 5. Shared Page Templates

Build reusable templates for:

| Template | Usage |
|---|---|
| Dashboard | Social Studio, CRM, Campaigns, Communities |
| Resource List | Contacts, products, events, members |
| Resource Detail | Contact profiles, courses, campaigns |
| Kanban | Deals, tasks, outreach follow-up |
| Calendar | Social posts, appointments, events |
| Editor | Courses, products, newsletters, coaching |
| Settings | Account, workspace, module settings |
| Analytics | Social, email, sales, event reporting |
| Form | Registrations, applications, surveys |
| Onboarding | Workspace and resource creation |
| Public Landing Page | Storefronts, courses, communities, campaigns |

Templates must support typed configuration and composition without embedding domain-specific business logic.

## 6. Universal Creation Wizard Engine

Create **one reusable creation/onboarding engine** for the entire platform.

All creation experiences must share:

- Same layout and styling
- Step indicator
- Back / Next / Finish buttons
- Conditional steps
- Step validation
- Draft autosave
- Resume later
- Review screen
- Error handling
- Responsive dialog or full-screen wizard
- Idempotent backend creation

Each module provides a configuration defining its steps, fields, permissions, validation schemas, and completion behavior.

Examples:

**Community:** Basics → Access & Pricing → Channels → Appearance → Review

**Course:** Basics → Access & Pricing → Curriculum → Appearance → Review

**Coaching:** Basics → Access & Pricing → Scheduling → Appearance → Review

**Product:** Basics → Access & Pricing → Delivery → Appearance → Review

**AI Assistant:** Basics → Model & Instructions → Knowledge → Tools & Permissions → Review

**Campaign:** Type → Basics → Location & Dates → Leadership → Features → Budget → Follow-Up → Review

**Event:** Basics → Venue & Schedule → Registration → Team → Review

**Newsletter:** Basics → Audience → Design → Settings → Review

Reuse common steps such as Basics, Appearance, Access & Pricing, and Review. Specialized steps remain modular.

**Never create a separate wizard engine for every module.**

## 7. Universal Editor Architecture

After creation, resources should open in a consistent editing interface.

Create a shared `EditorShell` with:

- Header and breadcrumbs
- Save status and autosave
- Editing navigation
- Main editor workspace
- Settings panels
- Preview mode
- Validation feedback
- Publish controls
- Unsaved-changes protection

Specialized editors can supply their own internal content.

Examples include the course curriculum editor, community manager, newsletter editor, product editor, and campaign configuration interface.

## 8. Universal Resource Lifecycle

Implement consistent UI patterns for:

**Create → Configure → Edit → Preview → Publish → Manage → Analyze**

Support draft, published, archived, and other domain-specific states as appropriate.

Do not force every resource to share identical backend lifecycles merely because the UI is similar.

## 9. Shared Access, Pricing & Entitlements

Create reusable components and backend services for:

- Free access
- One-time purchases
- Recurring subscriptions
- Memberships
- Private or invitation-only access
- Coupons and promotions
- Content gating
- Enrollment and access permissions

Communities, products, courses, coaching, and memberships should reuse these systems where appropriate.

Server-side authorization must enforce all access restrictions.

## 10. Shared Form Builder & Renderer

Create one reusable form engine for:

- Public signup forms
- Newsletter subscriptions
- Coaching applications
- Volunteer applications
- Event registrations
- Surveys
- CRM forms
- Evangelistic response forms
- Campaign registrations

Support field types, conditional logic, validation, multi-step flows, consent fields, submissions, and integrations.

Separate the internal form builder from the public-facing form renderer while sharing field definitions.

## 11. Shared Components & Resource Views

Build common components for:

- Data tables with sorting, filtering, pagination, and saved views
- Kanban boards
- Calendars
- File uploads and media libraries
- Rich-text editing
- Search and filters
- Activity timelines
- Team and contact selectors
- Pricing editors
- Publish checklists
- Status indicators
- Notifications
- Confirmation dialogs
- Empty, loading, and error states

The same resource-list system should support CRM contacts, social posts, events, products, and community members through configuration.

## 12. Shared Public-Facing Design System

Build reusable layouts for:

- Community landing pages
- Course sales pages
- Product storefronts
- Coaching booking pages
- Campaign landing pages
- Event registration pages
- Donation pages
- Public forms

Support responsive design, workspace branding, custom domains, accessibility, SEO, and appropriate privacy/consent controls.

Public pages may have a different visual presentation from the administrative dashboard but must use shared design foundations.

## 13. Central Component & Template Registry

Maintain a searchable internal registry of:

- Components
- Dashboard templates
- Page templates
- Wizard configurations
- Editor layouts
- Forms
- Public page templates

Document each component's purpose, configuration, supported states, dependencies, accessibility behavior, usage examples, and source license.

Coding agents must search the registry before generating a new component.

## 14. Module Integration Contracts

Every Harvest module must register its:

- Navigation and routes
- Required permissions
- Feature flags and plan requirements
- Dashboard widgets
- Search capabilities
- Notifications
- Analytics events
- AI assistant tools, if supported
- Settings pages

Modules should integrate through shared contracts while maintaining independent domain services.

## 15. Shared Data & State Standards

Use consistent conventions for:

- Server-side loading
- Client-side caching
- Data mutations and optimistic updates
- Pagination and filtering
- Error handling and retries
- Draft persistence
- Conflict resolution
- Permission-denied states
- Unsaved changes
- Loading and empty states

Avoid duplicating data-fetching and state-management logic across modules.

## 16. AI Agent Design Rules

Every coding agent must follow these rules:

1. Search existing components before generating new ones.
2. Extend or compose existing components where appropriate.
3. Never duplicate entire dashboard implementations unnecessarily.
4. Use established design tokens.
5. Adapt imported 21st.dev components to Harvest's design system.
6. Document third-party component licenses.
7. Keep business logic outside generic UI components.
8. Avoid oversized universal components with excessive conditional logic.
9. Build complete functionality, not decorative mock interfaces.
10. Add tests and documentation for reusable components.
11. Preserve consistency across desktop, tablet, and mobile.
12. Explain why a new component is necessary when an existing one appears suitable.

## 17. Testing & Quality Assurance

Implement:

- Component tests
- Wizard navigation and validation tests
- Form submission tests
- Accessibility and keyboard navigation tests
- Responsive layout tests
- Visual regression tests
- Light/dark mode testing
- Permission and error-state testing
- End-to-end workflows for shared components

A shared component change must be tested against representative modules that use it.

## 18. Implementation Order

**Phase 0A — Design Foundation**

Create design tokens, themes, navigation, shared components, documentation, and component showcase.

**Phase 0B — Page & Resource Templates**

Implement dashboards, lists, detail pages, Kanban, calendars, editor shells, settings, and public layouts.

**Phase 0C — Shared Engines**

Build creation wizards, forms, resource lifecycles, access/pricing, publishing controls, and template registry.

**Phase 0D — Reference Implementations**

Validate the architecture using three different modules:

- Social Studio
- CRM
- Communities

These reference implementations should prove that the shared UI systems are reusable before broad module development begins.

Do not require all three full business modules to be completed in Phase 0; implement only the representative workflows needed to validate the shared systems.

Then continue with the established Harvest development roadmap.

## 19. Required Documentation

Create:

- `docs/design-system.md`
- `docs/component-registry.md`
- `docs/page-templates.md`
- `docs/creation-wizard-engine.md`
- `docs/form-engine.md`
- `docs/editor-architecture.md`
- `docs/resource-lifecycle.md`
- `docs/module-contracts.md`
- `docs/frontend-architecture.md`
- `docs/third-party-ui-licenses.md`

Document architecture decisions and update these files as the system evolves.

## 20. Definition of Done

Phase 0 is complete when:

- All reference modules share one application shell.
- Common pages reuse shared templates.
- Community and course creation use the same wizard engine.
- Different resource types reuse the editor shell.
- Access and pricing components work across multiple resource types.
- Public pages use shared layout foundations.
- New components are registered and documented.
- Responsive, accessibility, and visual regression tests pass.
- No redundant dashboard or wizard infrastructure is introduced.
- Shared UI components support real data and functional backend workflows in the reference implementations.

---

## Final Principle

**Harvest must be built as one unified platform, not a collection of disconnected SaaS applications.**

Use shadcn/ui as the foundation, 21st.dev as a component source, and shared templates and engines as the core of the frontend architecture.

Build the reusable system first, validate it with real modules, and then scale it across the complete Harvest platform.

**Build once. Reuse everywhere. Maintain consistency.**


## Phone system font app-wide (founder, 18 Dec 2026)

On phones the whole app uses the system font stack (`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif`, `--font-ui` in every palette of `src/lib/theme-registry.ts`) instead of Geist, to match the founder mockups. The Bible reader keeps its own reading fonts (`--font-geist-serif`, Literata from `src/lib/bible/fonts.ts`).

## Phone header actions (founder decision, 22 Dec 2026)

**Top row (founder decision, 31 December 2026).** On the main phone screens of the ministry and the personal app: the profile picture on the left, the title in the middle of the screen, the bell on the right, with no pill, circle, border or shadow around the picture or the bell; 44px tap areas; the keyboard focus ring stays. Home shows the ministry's name without its square. A community keeps its own header. This replaces the joined group below for that row; `[data-top-row]` in `globals.css`.

Two or more action buttons standing together in a phone header are one joined group (`PhoneHeaderActions`, on shadcn `ButtonGroup`): filled segments 2px apart, fully round outer ends, 8px inner corners, no border, one shade off the header. A single button, the back arrow included, is a circle in the same fill. Each segment is at least 44px. A search field with its ••• is a field, not a group. Desktop is unchanged.

## Phone messages (founder decision, 30 December 2026)

One compact message at the bottom center, above the keyboard, the dock, any pinned save or action bar and the buttons at the foot of a screen or sheet, so it never covers the header. Only pinned bars and a footer lift it, never controls that scroll with their page, so it stays still under the finger; it keeps clear of the field being typed in; on a tablet it clears the keyboard too. Deviation from the bottom-center rule, proposed and not yet approved by the founder: while a dialog, drawer, menu or list is open it goes to the top, above the sheet or in the first place in a tall panel that lies over none of its controls (also when nothing is left at the bottom), so that a message does not cover a button that can be pressed, whichever came first. A failure that offers an action stays until it is used or closed, or until the same thing works later (`worked` in `src/hooks/use-failure.ts`). While a phone failure stands, what comes after waits; a waiting Undo is never dropped for a newer "Saved". The one global toaster does this; a screen never positions its own message.

## Phone list header order (founder decision, 30 December 2026)

One row, in this order: Search, the filter icon, then a primary (brand color) +. The + is the list's own add button and opens the list's own create flow; this replaces the 20 December rule that hid it on phones. A list whose filters and sorting are in its sheet passes `filter` to `PhoneMoreSheet`, which draws the filter icon named "Filters" instead of the ellipsis. Desktop is unchanged.
