# Desktop parity

Founder rule, 22 Dec 2026: everything new in `ui-rework` also works on desktop (1280 and 1440). See `ui-rework-session-brief.md`.

**State of this table: unfinished.** The ministry rows come from the UI reviewer's comparison of 1440 with 390 (`ui-rework` `edc0b382`, demo ministry, owner, light and dark; #760, #720, #780 and later PRs were not in it). The author of this file has not checked them in the app. Not looked at yet: 1280, detail pages, other roles, most of the free app on desktop, and the open PRs since `main`. Sizes are estimates (S: hours or less; M: about a day; L: more).

## Ministry app (`/workspaces/[tenantId]/…`)

| Feature | Page | Phone | Desktop | Owner | Size |
|---|---|---|---|---|---|
| Calendar without a connected account: Harvest events and tasks, All/Events/Tasks, search, Add event | `calendar` | yes | missing (only "Connect your calendar") | Builder 5 | L |
| Finance | `giving` | yes | partly: a narrow column on a wide screen; the ledger is behind ••• > "Full ledger and charts" | Builder 5 | M |
| Search across Harvest | every page | yes (Home) | missing (no button or field) | Builder 1 (Ctrl/Cmd+K) | M |
| Create: Note, Follow-up, Reminder, Invite someone, QR code; Gift and Expense apart | Create | yes | missing; "Gift or expense" is one entry | Builder 1 | M |
| Home: Customize, Favorites, Active projects, Recent/Pinned, tick off a task, Add task | `home` | yes | missing | Builder 1 | L |
| Sidebar icons | sidebar | yes | partly (wait for the founder's new sidebar before restyling) | Builder 1 | S |
| People: star a person; Archive/Restore | `crm/people` | yes | partly: the "Starred" view exists, the table has no star | Builder 4 | S |
| Forms: Published/Draft filter | `crm/forms` | yes | missing (search and sort only; seen with an empty list) | Builder 6 | S |
| Docs and Forms | `docs`, `crm/forms` | yes | partly: no sidebar entry, only the page menu in the breadcrumb | Builder 6 | S |
| Settings: Public identity, Branding, Locations, Invitations, Ownership, General preferences, Church network, Referrals, Danger zone, and Financial preferences, Payment connections, Billing, Activity history | `settings` | yes | partly: one level down or not in the side list; the Ministry tab opens on the personal Profile | Builder 7 | M |

Same functions on both: Tasks (desktop has more filters; the count cards are phone only), Docs (Archived and Trash are under Status), Files. Inbox: no connected account, conversations not compared.

Wording and repeats seen on desktop: Projects is titled "Campaigns" with "New campaign"; the ••• on People, Tasks and Projects opens the phone sheet and repeats the buttons beside it. Projects says "No campaigns yet" on both sizes while the phone Home lists two active projects (known; Builder 12).

## Free app (`/account`, `/bible`, `/discover`)

| Feature | Page | Phone | Desktop | Owner | Size |
|---|---|---|---|---|---|
| Home | `/account` | yes | partly: still the old "Welcome to Harvest" page at 1440 | Builder 2 | L |
| Sidebar entries | personal sidebar | yes | partly: entries missing | Builder 2 | M |
| Discover events | `/discover` | yes | not checked | Builder 2 | not sized |
| Notes, Events, Prayer, personal Calendar | `/account/…` | yes | not checked | Builder 3 | not sized |

The free app is further behind on desktop than the ministry side.

## For the new sidebar

To be listed here: every app of both sides, per role, so the founder's sidebar can be built quickly. Not written yet.
