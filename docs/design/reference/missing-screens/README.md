# Missing screens

Founder request, 24 Dec 2026: look through the app for screens nobody drew, draw them, build them. The search read the code at `b2da0f3e`; nothing was run. Check each finding in the code before building it.

Approved by the founder on 24 Dec 2026, all of them.

Drawings (sample data, phone, `?theme=dark` for dark):

- `screens-1.html?s=` `team`, `add`, `person` (a project's team), `edit` (a project's details), `answers`, `answer` (form answers), `shift`, `cancel` (cancel a volunteer shift)
- `screens-2.html?s=` `reports`, `report` (reported private messages), `show` (event in communities), `cancelled` (public page of a cancelled event), `join` (online event), `unsub`, `done` (stop newsletter emails), `requests`, `request` (privacy requests)
- `screens-3.html?s=` `event` (my registration with the check-in code), `wait` (waiting list on a public event), `lists`, `list`, `board` (task lists and the board), `approve` (send a social post for approval), `pledges`, `givers`, `notif` (personal notifications), `blocked`, `devices`
- `computer.html?s=` `news`, `vol`, `money` (newsletter list, volunteers and gifts at 1440 in the new look), `note`, `labels` (team notes and labels in the social inbox, phone)

- `screens-4.html?s=` phone: `fu`, `case` (follow-up), `arch`, `gone` (archive a community), `limit`, `consent`, `source`; computer: `dfu`, `dcase`, `pipe`, `fields`, `forms`, `content`, `mini`; tablet at 820: `tvol`, `tnews` (the pattern for every list at 768 to 1023)

Rules the drawings do not show:

- Computer: same content in the shared page and the shared window. All parts come from the shared Harvest components, no new ones.
- Form answers: only for roles that may read them today; the export follows the same permission. No "New" count unless something stores what was read.
- A cancelled shift or event stays visible to the people who answered. The notice is in the app and written by the database.
- The meeting link of an online event reaches only people who answered Going, never the public page source.
- "Subscribe again" goes through the normal sign-up and confirmation. The link never shows the full email address (`m•••@example.org`).
- A reported private message shows only what the evidence function returns; opening it is logged, as today.
- Making an audience from People for ads (B19) and answering an event without an account (C4) wait for a founder decision.
- Pledges and givers: owners, admins and whoever may read givers today; amounts per currency are never added together; every read is logged as today.
- Notifications: show a switch only for a kind the database can really mute.
- Blocked people are shown by the name they use in that community, to the person who blocked them only.
- A device shows a browser and system name in plain words, never an address on the internet.
- Follow-up: a person's name and what they wrote appear only for someone who may open that person or that answer today; anyone else keeps "Follow-up request". Every state the server knows stays reachable (the others are in the menu). "May be called" shows only real consent.
- Archiving a community: owners only. Members can read, nobody can post, comment, join or buy; it leaves Discover and the public page; paid access and courses keep working; "Bring back" restores it. Nothing is deleted.
- Limit reached: "See plans" only for owners; everyone else reads "Ask an owner". "Remove" only when the person may remove one.
- Record permission: only the kinds of consent that exist, with the notice text the server stores today.
- Connected drives: one drive per person until the server allows more; the privacy notice text stays the approved one.
- Counts such as "On 212 people" or "12 people" show only if the server can count them within the reader's permission; otherwise leave them out.

Who may see it: people's privacy requests (A5) and the do-not-contact switch (A6) are for owners and admins only, as the server already enforces (`crm-rights-export.ts`, `crm-restrictions.ts`); others see neither the screen nor the entry.

## Findings

Letters: S, M, L is the size; `+srv` or `+db` needs server or database work too.
## A. ministry money/people/projects (agent report; PROVEN unless noted)
1 M  Project team: add/remove/leader/invite/resend/cancel. project-team.tsx read-only -> Volunteers -> not editable (circle). Server ready: server/campaign-team.ts changeCampaignTeam, POST campaigns/[id]/team
2 M+srv Edit project details (name, description, dates, place, tz). GET only; quick-created projects lack place/tz and can't be activated
3 M  Form responses list + export. server listCrmFormResponses, GET crm/forms/[id]/responses unused; answers expire 90 days
4 S+srv Cancel/delete volunteer shift
5 M  Privacy requests of people (copy/correct/delete): crm-rights-requests.ts, API rights-requests
6 S  Do-not-contact switch: crm-restrictions.ts, contacts/[id]/restriction
7 M+srv Merge/remove duplicate organization
8 M? Connect response detail -> link to follow-up (names hidden on purpose)
9 M+srv Pledges list + edit
10 M Donors, Funds pages
11 M? Event guests: export, message, names
12 S+srv Recurring gift: change amount/frequency/giver
13 M Task lists: create/rename/color/archive (server ready)
14 M Task board view (getTaskBoard ready)
15 S+srv Delete/archive form
16 S? Delete draft event
17 S+srv Reopen closed fundraiser
18 S/M Courses/products restore, duplicate
19 S/M People without activity 24 months (crm-inactivity.ts ready)
20 S Shift reminder (server action ready)
21 M Assisted response (test only)  22 S beginner course setting
23 S Coming soon rows: Docs share (Livestream, Schedule as blog), Settings Activity history
24 S dev wording en.json:3171, 2858  25 webhooks/background jobs admin (low)
Unreachable: campaigns/[id]/connect/forms; campaigns/[id]/boards; old budget tab component
## B. publishing/communities/settings (agent, PROVEN)
1 M reported private messages: api/communities/[slug]/chat/dms/reports/* (community-dm.ts:120-137) no screen; hosts get a notice for nothing
2 S/M put event in community: events/[id]/communities/[cid] PUT/DELETE (events.ts:121)
3 M social approval: setting on/off, Send for approval, notices, APPROVAL_REQUIRED text
4 M connect WordPress/Wix step (blog/destinations) -> B3 articles
5 L privacy requests (=A5)  6 M archive/delete community (+srv)
7 M delete/archive: newsletter campaigns, automations, social drafts, auto-DM; restore sign-up form (+srv)
8 M/L activity history (drawn in settings reference)
9 S Settings rows "Coming soon" for working things: church directory, track clicks, posting times, Organizations, contact support
10 9 of 16 Settings>Applications pages only "Coming soon" -> hide
11 legal pages (B7 U13-09)  12 S/M active sessions (drawn settings-reference:499)
13 M community statistics  14 inbox notes 15 saved replies (B3) 16 labels + bulk
17 own newsletter templates 18 saved unfinished ads 19 audience from People (consent decision!) 20 social calendar link (B3)
21 S /platform home + links between staff pages 22 church referral review 23 inactive people (=A19) 24 email suppressions 25 /discover/manage no desktop link
Leftover: chat info "Photos and files are coming soon" x2; components without importer: audience-field, settings-panels, plan-usage-menu, event-public-page-field, marketing-badge, word-cards
## C. personal + public (agent, PROVEN)
1 S/M newsletter unsubscribe page (link gives raw data)  2 M+db meeting link for public registrants (0064:163 refuses)
3 M cancelled event page + notice + stays in My events (0321 no trigger on cancel)
4 L register without account (product decision)  5 M ministry invitation page as drawn (public-pages/give-article-document-invitation), other account, decline, ended states
6 M waiting list public event  7 M my registration (GET /api/account/events: pass, calendar, replay)
8 S contact support  9 S can't get into email  10 S event place on member page (events/[eventId]/page.tsx:42)
11 M blocked people list  12 L personal notification settings (kinds)  13 /@handle/ministry no way in -> event list + give via page blocks
14 S/M leave course  15 L quizzes (B1)  16 course finished  17 article page as drawn: writer, closing card  18 closed fundraiser page
19 shared doc as drawn  20 = sessions  21 visibility/who can message  22 campaign invite accepted: no button  23 declined application, decline community invite
24 S app settings pages empty -> hide  25 S newsletter confirmed/invalid no way on; My events Discover link wrong (?section=events should be type=event)
Leftover pages: /coming-soon/[tab], /profile, /welcome/ready, /account/downloads, /creators/[id]/catalog duplicate, discover/legacy.tsx
