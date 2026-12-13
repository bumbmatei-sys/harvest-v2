# Settings area plan

13 December 2026. Direction only: this plan approves no build, migration or deployment; each PR below still needs its kit approval list, independent review and screenshots. Founder decisions behind it: [13 Dec 2026](../decisions/2026-12-13-founder-decisions.md).

Settings becomes one place, opened from the profile menu, with two halves: **You** (every account) and **Ministry** (the ministry that is open, by role). Every setting saves on its own; only a few acts that can't be undone ask to confirm. This plan was read from main at `1d274a4` on 13 Dec 2026. It is a plan only: nothing is built.

## In one screen

- **Goes:** every Save button and save bar in Settings, the Ministry theme block, the old Your profile page, the theme picker in the profile menu, Your ministries, Create a ministry, the Storage button, and the Ministry type setting.
- **Moves in:** notifications (today phone only), security, privacy and data, calendar sync, the ministries you help as staff, and links to each module's setup.
- **New:** Plan and billing, a desktop Notifications page, Transfer ownership (the server exists, no screen), Export ministry data, Delete ministry, change email, and a profile photo.
- **Stays in its module:** settings that belong to one item, like a form, a community, a channel, a give page or a post.

## Principles

1. **One door.** Profile menu > Settings. On desktop it stays the pop-up with the side list; on a phone it is a full-screen list where each row opens a full-screen page. Same sections, same order, on both. Deep links keep working through `?settings=<section>`.
2. **You vs Ministry.** You holds what follows the person everywhere. Ministry holds what belongs to the ministry that is open. A free personal account with no ministry sees only You.
3. **One account owns one ministry (12 Dec).** The owner sees their ministry. When someone is staff in another ministry and opens it, the Ministry half shows that ministry, trimmed to their role.
4. **Roles decide rows, not pages.** Owner sees everything. Admin sees everything except Plan and billing, Transfer ownership and Delete ministry. A member with Settings manage access (25 Nov model) sees Ministry details only. Every other member sees You only. Routes keep their own permission checks.
5. **Item settings stay with the item.** A form's, a community's, a channel's, a give page's or a post's options stay where that item is edited. Settings only holds ministry-wide setup, and links to it.
6. **Nothing to save.** Changes save as you make them, with one status line per page. Confirms are only for acts that can't be undone or that cost money.

## Settings map

Sixteen pages: eight under You, eight under Ministry. Rows in reading order, phone and desktop alike. "Today" says where the setting lives now.

### You (every account)

| Page | What you set | Today | State |
| --- | --- | --- | --- |
| Profile | Photo, display name, city, bio; per-community profile (name, bio, links, who can see it) | Account panel (name, city); Profile section (per community, save bar) | Rework, photo is new |
| Account | Sign-in email (change it), language | Account panel and `/account/profile`, both with Save | Rework, change email is new |
| Appearance | Day, Night or System; theme (the 12 themes); saved to your account, so it follows you to every device | Settings Appearance; theme picker in the profile menu; Day/Night toggle in the sidebar | Move, no ministry block |
| Notifications | Task reminders (due, overdue); one switch per area (Communities, Office, Social, Task assignments, Volunteers, Ministry admin); per-community replies, likes, announcements, mute, email frequency | Phone Settings list only; community sheet and email dialog, both with Save | Desktop page is new |
| Calendar | Calendar sync link: get, reset, turn off | `/account/preferences/calendar` | Move |
| Ministries | The ministries you help as staff: open, leave | Your ministries screen and switcher | Rework |
| Privacy and data | Download my data; response preferences; accept direct messages from community members; Delete account | Preferences hub, community profile tab, `/account/delete` | Move |
| Security | Sign out, sign out everywhere, active sessions | Phone list and Account panel | Sessions list is new |

### Ministry (the open ministry)

| Page | What you set | Who | Today | State |
| --- | --- | --- | --- | --- |
| Ministry details | Name, logo, time zone, ministry type shown read-only from the plan, link to the ministry's public page (link in bio) | Owner, admin, Settings manage | Ministry panel and `/settings` page (type cards, Save and save bar) | Rework |
| Plan and billing | Plan, ministry type, seats, payment method, invoices, change or cancel plan | Owner | Nothing (Dodo is a placeholder) | New |
| Members and access | Members, invitations, role, per-area access, Transfer ownership | Owner, admin (manage admins only if granted) | Members panel, member sheet with Save; transfer has a server route only | Rework, transfer screen is new |
| Connections | Social accounts; later Office mail and calendar | Owner, admin, social connect | Connections panel | Exists |
| Church network | Linked churches, requests | Owner | Church network panel | Exists |
| Referrals | Referral liaisons (test only today) | Owner, admin | Referrals panel | Exists |
| Module setup | One row per module, each opening its own setup: CRM fields, pipelines and Organizations on or off; Social inbox hours and posting schedules; Newsletter sender, domains, mailing address, click tracking; Giving receipt footer and ways to give | By module permission | Spread across modules, most with Save | Links, autosave |
| Data and danger zone | Export ministry data (CRM, giving, communities, files); CRM inactivity rule (flag after 2 years); Delete ministry (plan cancelled at once, data erased after 30 days) | Owner (export: owner, admin) | Nothing | New |

## What moves, merges or goes

Every row below was read in the code on main; paths are where a builder starts.

| Item | Where it is today | What happens |
| --- | --- | --- |
| Old Your profile page (desktop page with side menu, language only) | `src/app/profile/page.tsx`, `profile-form.tsx`; menu link in `app-shell.tsx` line 163 | Goes. Language lives in Account |
| Theme picker in the profile menu | `BrandThemeMenu` in `theme-controls.tsx`, placed at `app-shell.tsx` line 164 | Moves to Appearance |
| Day/Night toggle in the sidebar | `ThemeToggle`, `app-shell.tsx` line 347 | On phones, a dropdown only in Settings > Appearance; desktop stays as it is |
| Ministry theme block | `appearance-form.tsx` inside Appearance, and the `/workspaces/[id]/appearance` page | Goes. It repeats the theme grid above it; only each person's own theme stays |
| Ministry type setting | `ministry-type-cards.tsx` in `ministry-settings-form.tsx`; `audience-field.tsx` in the create form | Goes. Set by the plan bought; shown read-only in Ministry details |
| Your ministries and Create a ministry | `src/app/workspaces/page.tsx` (with the create card), sidebar Workspaces link, switcher's Create link | Goes. After sign-in you land on your ministry's Home; staff ministries are listed under You > Ministries |
| Storage button on ministry cards | `src/app/workspaces/page.tsx` | Goes with that screen; Files stays in Office |
| Ministry settings full page | `/workspaces/[id]/settings` | Becomes a link that opens Settings > Ministry details |
| Free app Preferences hub | `/account/preferences` (`preferences-hub.tsx`) | Merges into the You half; the phone list stays the same rows |
| Notification switches | Phone Settings list only (`settings-home.tsx`) | Desktop gets the same page |
| Community notifications and email frequency | `notification-settings-sheet.tsx`, `email-frequency-dialog.tsx` | Also listed in You > Notifications, per community; both drop Save |
| Inbox hours, twice | `inbox-settings.tsx` and `auto-dm/hours-form.tsx` edit the same record | One form, reached from both places |
| Transfer ownership | Server route `api/workspaces/[id]/ownership-transfer`, no screen | Screen in Members and access |
| Settings APIs with no screen | `social/approvals/settings`, `connect/settings`, `communities/[slug]/chat/settings` | Each gets a row inside its own module |

### Save buttons that go

Account form, Ministry details (inline Save and save bar), ministry theme form, member sheet, community profile save bar, community notification sheet, email frequency dialog, receipt footer, newsletter sender setup, inbox hours, Edit Home, and the CRM field and pipeline dialogs.

Editors lose their save bars too: community editor, ministry page, link in bio and chat channels.

## Autosave and the few confirms

Settings reuse the autosave the editors already use (`useAutosave` in `src/hooks/use-autosave.ts`: one save at a time, retries when the connection comes back). No new save system.

- **Switches, choices and pickers** save the moment they change.
- **Text fields** save when you leave the field, or after a short pause while typing.
- **One status line per page:** Saving, Saved, or Couldn't save with Try again. A refused value goes back to what was saved and the field says why.
- **Checks before saving:** an address or handle that must be unique is checked first and only saved when free.
- **Ministry changes stay audited**, one entry per saved change.
- **Undo, not confirm,** for small removals that can be brought back (archive a CRM field or stage): a toast with Undo.

### These still ask first

| Action | How it confirms |
| --- | --- |
| Transfer ownership | Dialog naming the new owner; they accept by invitation |
| Delete ministry | Dialog where you type the ministry name; cancels the plan at once; data erased after 30 days |
| Delete account | The existing delete page; refused until you transfer or delete your ministry |
| Change or cancel plan | The billing provider's checkout or confirm step |
| Remove a member, or make someone an admin | Short dialog |
| Sign out everywhere, disconnect a social account | Short dialog, as today |

## Settings that don't exist yet

| Setting | Page | For launch? | Waits on |
| --- | --- | --- | --- |
| Plan, seats, payment method, invoices, change or cancel | Plan and billing | Yes | Dodo sandbox and plan list |
| Ministry type set by the plan | Plan and billing, shown in Ministry details | Yes | Plan list naming the three types |
| Transfer ownership screen | Members and access | Yes | Nothing; server exists |
| Delete ministry | Data and danger zone | Yes | What happens to the plan and data |
| Export ministry data | Data and danger zone | Yes | Which areas go in the export |
| Desktop Notifications page | Notifications | Yes | Nothing; phone version exists |
| Change sign-in email | Account | Yes | Email code check on the new address |
| Active sessions list | Security | Yes | Nothing; sign out everywhere exists |
| Profile photo upload | Profile | Yes | Nothing; files storage exists |
| Email digest and phone push for notifications | Notifications | Later | Push setup in the phone app |
| Office mail and calendar accounts | Connections | Later | Office connectors (16 Nov scope note) |
| AI assistant: usage limits and history kept | Module setup | Later | Your final AI limits and retention |
| Donation and store payouts | Module setup (Giving, Store) | Later | Payment provider choice |
| Custom domain for the ministry site and link in bio | Module setup (Website) | Later | Site address runbook and DNS |
| Help, terms, privacy policy, app version | Bottom of the You list | Yes | Final policy pages |

## Suggested build order

Five PRs, each with its own independent review, screenshots on desktop and phone in day and night, and a kit approval list before any new visual piece.

1. **Clean-up (removals only):** old Your profile page, ministry theme block, ministry type setting, Your ministries, Create a ministry, Storage button; land on your ministry's Home after sign-in; theme picker into Appearance. No new screens, so no kit list.
2. **Autosave everywhere in Settings:** Account, Ministry details, Members, community profile and notifications, then the module setup forms and every editor that has a save bar (community editor, link in bio, chat channels). Reuses `useAutosave` and the shared status line.
3. **You half:** desktop Notifications page, Ministries, Privacy and data, Security with sessions, change email, profile photo.
4. **Ministry half:** Members with Transfer ownership, Module setup rows, Export ministry data, Delete ministry. One account, one ministry may need a database rule and a migration.
5. **Plan and billing:** after the Dodo sandbox and the plan list; ministry type comes from here.

## Decisions (13 Dec 2026)

Matei answered the ten open questions on 13 Dec 2026. All ten are settled.

| Topic | Decision |
| --- | --- |
| Plan and billing | Owners only |
| Ministry theme | The Ministry theme block under the theme grid goes, because it repeats the grid; there is no ministry-wide default theme, only each person's own theme |
| Day/Night | On phones, a dropdown that lives only in Settings > Appearance; desktop stays as it is |
| Appearance | Saved to the account, so it follows you to every device |
| Save bars | Gone in every editor too (community editor, ministry page, link in bio, chat channels), not only Settings |
| Delete ministry | Plan cancelled at once; data kept 30 days, then erased |
| Owner deleting their account | Must transfer or delete the ministry first |
| Export ministry data | CRM, giving, communities and files |
| Settings with no screen | Social approvals, Connect and community chat settings each get a row inside their own module |
| Launch list | The 10 new settings marked Yes are launch; the 5 marked Later wait |
| Ministry page | The ministry page and link in bio become one public page; Ministry details links to link in bio. CRM Organizations stay, with a switch in Module setup to turn them on or off |
