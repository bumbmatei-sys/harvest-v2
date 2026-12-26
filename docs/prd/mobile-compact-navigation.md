# Compact mobile navigation for Personal and Ministry

**Proposal for design and engineering review · 19 December 2026** · Targets the `ui-rework` integration branch (founder decision 19 Dec). The founder's layout reference is `docs/design/reference/navigation/nav-reference.html`; where this PRD and that layout differ, the layout wins.  
**Owners** Product decides placement and rollout. The shell builder owns shared navigation. Module owners retain their routes, records and actions.

[Interactive reference](../design/mobile-compact/index.html) · [Navigation model](../../src/lib/compact-phone-navigation.ts) · [React hook](../../src/components/phone-nav/use-compact-phone-navigation.ts) · [Dock and page picker](../../src/components/phone-nav/compact-phone-dock.tsx) · [Tests](../../tests/unit/compact-phone-navigation.test.ts)

## Start here

Open the HTML file locally in a browser. GitHub displays source. From a checkout, run `python3 -m http.server 8787 --directory docs/design/mobile-compact` and open [the preview](http://localhost:8787). No sign-in, packages or service credentials are required. Reload to clear the sample data.

1. In Grace Church, open the fourth button, choose Finance and record a gift with **+**. Return Home and check the fourth icon. Open the grid again, select Edit and change a favorite.
2. Open People, choose a person and add a follow-up. Check Tasks. Open Inbox, read a conversation and save a draft.
3. Tap the account name and choose Personal. Open the verse, then create a note. Explore Events and switch back. The two sets of shortcuts and records stay separate.

The reference reconstructs the proposed interaction in standalone HTML. ClickUp screenshots informed the pattern. All icons and sample interactions are local. The dark styling illustrates hierarchy. Production uses Harvest tokens, approved shared controls, localized labels and the user's theme. Sample forms only change memory. They do not send messages, post content, transfer money or provision features. Project links illustrate handoffs. Actual project views must retain the project ID.

## Decision and scope

Users on a phone lose time scanning multiple navigation levels before they can read, respond or record something. Keep three predictable destinations in reach, put remaining tools behind one expandable button and give creation a separate target. Personal serves an individual reading, learning and participating. Ministry serves an authorized team member doing work on behalf of an organization. Switching context changes the available tools, identity, data and actions together.

**Release criteria** From any supported list screen, a visible fixed destination takes one tap, an available tool takes two, and an eligible creation form takes at most two before any required entity selection. Every previously reachable authorized page remains reachable. No forbidden links, duplicate global Create controls or cross-account data flashes are acceptable. A person with no ministry can use Personal independently.

This proposal changes phone placement under the existing lg breakpoint. The current [unified navigation acceptance criteria](../acceptance/unified-navigation-a.md) remain in effect until rollout approval. Preserve desktop, public pages, existing sign-in return paths, [onboarding](../acceptance/first-run-onboarding.md), entitlement rules, record editors and billing. The PR supplies optional components. It leaves existing shell imports and defaults intact.

## Anatomy and behavior

| Surface | Required behavior |
| --- | --- |
| Top bar | On Home show current identity, name and switch chevron. On a list use the page title and retain a way to identify the active account. Keep notifications and avatar distinct. On detail show Back, title and relevant actions. |
| Search | Open the existing scoped search. Prioritize current page, then eligible destinations and authorized records. Keep query-driven Discover links intact. Clear results on scope change, cancel stale requests, distinguish no matches from failure and offer retry. |
| Page picker | Under the title, show one horizontally scrolling row only when multiple distinct pages exist. Bring the active item into view. Preserve local filters and record tabs. Avoid repeating a second shell row above the dock. |
| Dock | A floating rounded bar contains up to three fixed links plus the expandable Apps control. Use a separate round + to the right when eligible. Keep the existing safe area, scroll reveal and reserved bottom space. No dock on routes where the resolver suppresses it. |
| Apps | The whole fourth target toggles the grid. A chevron signals expansion. Start with a grid icon in Ministry and Bible in Personal when available. Choose a tile to navigate and close. Remember the icon only once its route becomes active. A fixed tab keeps the last icon but removes its active highlight. |
| Edit | Let the user toggle eligible Home favorites, including fixed links. Apply immediately, with a visible check and pressed state. Done returns to the grid. An intentionally empty list stays empty with a Customize Home action. |
| + | Open the existing searchable Create sheet. Rank relevant actions first while retaining all allowed actions. Choosing an action opens its existing route or composer. Cancel restores the original list, filter and scroll. |

Use three columns at narrow widths and four when labels fit. Allow wrapping and vertical scrolling. **Founder decision 19 Dec 2026:** the grid expands inside the dock, directly above the dock row, as in the founder's layout (`docs/design/reference/navigation/nav-reference.html` on `ui-rework`); it is not a separate bottom sheet. It still traps focus, has a backdrop that dismisses it and closes on Back or Escape. The optional React component's PhoneSheet variant is superseded. Do not mount two independent active sheets. Back or Escape dismisses the top layer before navigating. Closing returns focus to the opener. Selecting a page moves focus to the new title. Preserve unsaved-work guards on context changes.

## Personal

Home order is verse of the day, Favorites, Continue learning, My communities, Upcoming events and Recently saved. Each section opens its source, collapses independently and disappears when its feature is unavailable. Resume at the latest accessible lesson. Show a short discovery invitation for an empty library. Avoid empty numeric cards and workspace management prompts.

| Position | Content and destination |
| --- | --- |
| Home | Dashboard and activity. A signed-out protected link must preserve its existing return URL. |
| Discover | All, communities, courses and products. Preserve search and type filters. Collapse identical community URLs into one visible choice. |
| Connect | Start at joined communities. Provide eligible community posting there. The reference also illustrates conversations. Bind these only when a personal messaging source is available. |
| Apps | Bible, Library, Learning, Notes and Events, subject to built pages. Bible includes available reading and bookmark pages. Library covers resources and downloads. Events includes upcoming, going and past. |
| Avatar | Profile, Account, Appearance, Notifications, Privacy and security, My ministries, Integrations, Help and support. Retain the existing Settings routes. |

Default favorites are Bible, Learning and Notes when present. Saved, Serving, Prayer, Churches, standalone Communities and Calendar in the reference illustrate potential shortcuts. Keep them out of the shipped grid until backed by eligible pages. Settings stays reachable through the avatar. A personal note must remain private when switching to a ministry.

## Ministry

Start Home with **Today**, **Follow-ups**, **Messages** and **Upcoming**. Each count and its destination share the same access, date and status filters. Use the workspace time zone for due dates. Hide unavailable cards and reflow. Zero is valid, an unknown count gets a loading or retry state. Follow with Favorites, My work, Active projects, Recent and Pinned. Start with People, Projects, Finance and Social favorites where permitted. Limit summaries to a few actionable rows and provide a route to the full list.

| Destination | Content and next action |
| --- | --- |
| Home | Overview and activity. A task completion updates its source and Today. Restore the prior state on failure. |
| Inbox | Mail and unified Inbox. Preserve channel distinctions, unread filters, thread identity, reply permissions and draft ownership across email, Harvest, social messages and comments. |
| People | People, companies, pipelines, volunteer teams, requests and availability, imports, newsletter audience, connect links, responses, follow-up and referrals. A person detail retains person context for eligible actions. |
| Projects, Tasks, Calendar | Campaigns appear as Projects. Project Overview, Tasks, Team and Budget retain scope. Tasks and Calendar are also direct tools. |
| Finance, Giving | Ledger and budget in Finance. Fundraising, gifts, recurring gifts, imports, receipts and ways to give in Giving. A project expense or gift must use the canonical ledger and update both views once. |
| Social, Newsletter, Forms | Publishing, planner, ads and auto-DM. Campaigns, senders and automations. CRM and signup forms. Keep approval and review flows in the relevant module. |
| Communities, Courses, Store, Events | Keep existing membership, learning, product access, store dashboard, product and event routes. |
| Docs, Files, Website, Reports | Documents, files and browser. Public profile, link in bio, articles and discovery. CRM reports plus social, newsletter and store dashboards or analytics as mapped in the model. |
| Avatar | Ministry profile including @handle, Members and access, Preferences, Applications, Connections, Plan and usage, Data and security. Show the current ministry and role. Keep profile edit rights and handle validation with the existing owner. |

Apply visibility before grouping. Omit empty groups and compact the remaining links without promoting an arbitrary tool into a fixed slot. New allowed pages fall under More until intentionally placed. Treat unexpected More entries as a coverage test failure. Preserve original URLs, labels and query strings. Never derive paths from translated names.

## Creation and permissions

Use the approved resolver output for the current viewer on every change of account, membership, feature set or route. Respect dock and createHere. Omit + when no action survives. The reference shows the broader intent, including private notes and prayers, gifts, expenses, messages and invitations. **Do not manufacture actions from those samples.** In the current unified Personal resolver, + is available for eligible community composers on Yours. Preserve the encoded community and category. For Ministry, prioritize a person in People, a task in Tasks, and eligible gift or expense actions in Finance. Keep provider connection, approval, validation, duplicate prevention and save error recovery in the destination.

Server checks remain authoritative on reads and writes, including deep links. On revoked access clear affected results, close invalid overlays and recover to a permitted route. Never silently reroute a pending write to a different tenant. On offline failure retain recoverable drafts within the original scope and offer explicit retry. Never simulate a successful write.

## Builder handoff

1. Reuse [the existing phone shell](../../src/components/phone-nav/phone-nav.tsx) and [unified resolver](../../src/lib/unified-navigation.ts). Add an opt-in branch only in unified phone mode. Leave the legacy flag-off path and desktop unchanged. Mount a separate compact child so hooks stay unconditional.
2. Feed the child the actual resolver values. Use the signed-in user ID, or an empty string for anonymous Personal. Include the pathname and relevant query in routeKey. Remount the child on viewer or tenant change to discard open Create state. Share one hook instance with Home, the page picker and dock.

```tsx
// In the Personal caller, result is resolveFreePhoneNavigation(...) including built-only search.
const personalProps = { mode: "personal" as const, userId, routeKey, ...result }

// In the workspace caller, nav is resolveUnifiedPhoneNavigation(...) for this viewer.
const ministryProps = { mode: "ministry" as const, userId, tenantId, routeKey, nav }

// In the shared compact child, props is CompactPhoneProps.
const model = useCompactPhoneNavigation(props)
const pages = <CompactPhonePages model={model} labels={labels} pageLabel={item => t(item.label)} />
const dock = <CompactPhoneDock model={model} labels={labels} />
```

3. Provide localized navigation, apps, close, edit and done strings and a group function keyed by group.id. Use ComponentsAppShell for existing page labels. Place pages under the title and dock in the reserved slot. Remove the old tab bar, shell pills and floating + only in that branch. Retain PhoneSearch, notifications, Back, scroll reset, safe-area padding and any page-owned controls. Reconcile section swipe with the visible page order. Disable swipe across unrelated groups and while a modal is open.
4. Render model.favorites using each target.href and registry icon. Keep badge counts from existing authorized sources. **Founder decision 19 Dec 2026:** Home favorites and collapsed Home groups are stored on the server so they follow the person across devices: `home_layouts.favorites` and `collapsed_groups` for a ministry, the person's own profile row for Personal (`user_profiles.personal_favorites` and `personal_collapsed_groups`, read and written through `GET` and `PUT /api/account/home-prefs`; migration 0263, the shell builder's PR A on `ui-rework`). Only the last-used tool stays on the device, under the `hv:` prefix that sign-out clears. Never store messages, record IDs, search terms or URLs. A corrupt or unknown value falls back to defaults.
5. The shared PhoneCreateMenu controls its own modal. Do not also open a second Create sheet from dispatch. Use the existing phone modal history integration for Android Back. Finish route-driven dismissal and badge integration in the host. Connect Home sections incrementally to existing data. The prototype is never an application data source.

## Acceptance and rollout

| Check | Expected proof before activation |
| --- | --- |
| Personal, signed out and signed in | Protected links return to the requested page. Events stays visible. Unbuilt placeholders stay hidden. Only a permitted community opens its composer. |
| Ministry owner and restricted teammate | Compare page and Create links to resolver output. Revoke a visible grant while the sheet is open. No retained shortcut or direct request bypasses authorization. |
| Switching and reload | Choose Finance, go Home, switch to Personal, change pins, switch to a second tenant, return and reload. Each scope restores only its own valid IDs. Test corrupt and blocked storage. |
| Navigation | Enter via deep link, change page, open the grid, edit, cancel and use Back. Check selection, focus, scroll and filters. Check one-page groups and duplicate URLs. |
| Completion | Create one authorized item, verify the destination and Home refresh once. Exercise validation, interrupted save and retry. A failed save keeps the user's input and shows the error. |
| Devices | Test 320, 390 and 430 CSS px, landscape, large text, light and dark themes, keyboard, screen reader, reduced motion, Android Back and iOS safe areas. Check desktop at and above lg. |
| Performance | Compare warm navigation and sheet-open times on the same midrange phone before and after. Target visible local feedback within 100 ms. Opening Apps should fetch no module data. Check long lists, horizontal gestures and slow networks. |

Run `npm test -- tests/unit/compact-phone-navigation.test.ts` in the installed repository, then the repository type, lint and build checks. Add mounted interaction and end-to-end coverage to the shell change. Record completion, tap counts and latency separately by mode in QA. Do not collect search text or content. No analytics provider is required.

Ship in stages after approval. First exercise both shells internally, then compare the acceptance journeys with the current layout, then enable a limited cohort. Stop on lost routes, tenant leakage, duplicate actions or navigation regression. The shell owner rolls back by disabling the compact branch. No schema migration or record conversion is required.

## Review record

The founder requested less clutter, both contexts, expandable navigation, a separate + and integration help. Keeping the current five ministry destinations would cost less but leave the extra navigation layers. A separate mobile registry would duplicate permission logic. This proposal reuses filtered records and adds one placement map. Maintenance consists of placing new IDs, updating translations and rerunning coverage. No new paid service is proposed.

| Constitutional criterion | Proposal assessment |
| --- | --- |
| Mission and simplicity | Pass for design review. The Home journeys and tap budgets prioritize participation and field work. |
| Existing functionality and architecture | Pass for the adapter. Existing navigation, PhoneSheet, Button and PhoneCreateMenu supply links and controls. |
| Integration and evidence | Partial. Resolver tests and standalone interactions cover the model. Live Home, shell and module handoffs await integration. |
| Privacy and security | Partial. Scoped IDs and filtered links are covered. Server and tenant-switch negative tests remain required. |
| Cross-device and performance | Unreviewed until mounted device checks and measurements are attached. |
| Sustainability | Pass for scope. Free Personal access remains independent and no provider, plan or payment terms change. |

See the PR for commit, environment and test evidence. Independent review, final placement approval and release checks are pending. No constitutional amendment, provider activation, migration, production rollout or merge is authorized by this document.
