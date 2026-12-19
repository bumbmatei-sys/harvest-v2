# Settings layout (18 Dec 2026)

Restructures Settings for the ministry pop-up and the free app to the founder's layout reference `docs/design/settings/settings-reference.html`. Structure, grouping, order and screens come from the reference; the visual style follows the phone pieces of #617 (one-row header, bottom sheets, no pill rows). Merge main after #617 lands for the final visuals.

## What changed

- **Registry** (`src/lib/settings-sections.ts`): sections are now You (Profile, Account, Appearance, Notifications, Calendar, Ministries, Privacy and data, Security), Ministry (Ministry details, Plan and usage, Members and access, Church network, Referrals, Connections, Module setup, Data and migration), Your activity (Purchases and receipts, Saved items) and Support (Help and support). Role and feature gating is unchanged where a section existed; `Calendar` follows the existing events switch, `Data and migration` follows `crm:export`.
- **Home** (`settings-home.tsx`): profile card (avatar, name, ministry or email, role pill), Ministry / Personal underline tabs (only for a person with a ministry; not a pill switch), grouped rows with right-side hints (mode, ministry name, email), and a search button.
- **Context**: inside a ministry the Ministry view opens; Personal shows Your activity and hides the Ministry group. A person without a ministry sees the personal view only. The free app's account menu now follows the same grouping (You, Your activity, Support) and keeps its switch to a ministry.
- **Search** (`settings-search.tsx`): client-only bottom sheet over the registry (names plus keywords).
- **Autosave**: Account (profile) and Ministry details save by themselves and show "Changes saved" (`use-settings-autosave.ts`, `saved-status.tsx`). The Save buttons were removed from those two forms. Onboarding keeps its Save and continue.
- **Appearance**: unchanged (the existing theme picker, only placed in the new structure).
- **Panels** (`settings-more-panels.tsx`): Notifications (existing switches), Calendar and Ministries and Purchases/Saved/Help (rows into existing pages), Privacy and data (response preferences, Download my data, Delete account), Security (Sign out, Sign out everywhere behind the existing confirm), Module setup (existing setup pages per module), Data and migration (CRM export and import).
- Plan changes stay "Coming soon" (billing is not connected). No new backends.

## Danger actions

- **Delete account**: refuses while the person is the only owner of a ministry. Verified: `accountDeletionBlockers` returns the sole-owner ministries and `deleteMyAccount` refuses until each has another owner (integration test `tests/integration/your-data-delete.test.ts`, "blocks the sole owner of a ministry until someone else is an owner"). The Privacy and data row opens the existing `/account/delete` page with its typed confirmation.
- **Sign out everywhere**: the existing confirm dialog.

## Hidden rows (no backing on main; not shown, not "Coming soon")

Add each when its backend exists:

| Row | Why hidden |
| --- | --- |
| Serve directory | No code, route or table. |
| Delete ministry (type the name) | No workspace delete route; "erased after 30 days" would need a soft-delete job. |
| Recently deleted | No trash or restore (only doc page versions). |
| Connected apps | Nothing backs it. |
| Active sessions list / sign out one device | Only Sign out and Sign out everywhere exist. |
| Export ministry data beyond CRM; Import for Projects and Files | Only the CRM export and import exist. |
| Retention: "Flag inactive CRM records after 2 years" | Only a read route (`crm/inactive-contacts` GET); no setting to write. |
| Terms, Privacy policy, About Harvest | No pages in the app. |
| Transfer ownership | The route (`/ownership-transfer`: offer, accept, decline, cancel) exists but no screen offers or accepts a transfer; building both ends is new work. |
| Remove member | No route removes a member (access changes only change role and grants). |
| Personal time zone | Founder decision: no row (language only). |
| Community profile and Community alerts as separate screens | Not duplicated: the Profile section keeps the existing community profile form, and Notifications links to the community notices page. |

## Checks

Run on a production build with synthetic data (see the PR for the exact list and the 390px screenshots).

## Founder decisions (18 Dec 2026)

- The founder's HTML mockups count as approved sources: no kit code is needed where a mockup covers the screen. This restructure follows `docs/design/settings/settings-reference.html` and adds no kit item.
- Colours come only from the shared theme tokens. The mockup values are the Original theme defaults and the other themes recolour; this change adds no fixed palette (the source guard passes).
