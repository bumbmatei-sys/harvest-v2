# End list: small points fixed once, in one round

Checked line by line against ui-rework ea62bed5 on 25 December 2026. Each numbered group is one job for one builder.

Read against ui-rework ea62bed5 plus the eight package 13 heads; points about other PRs on their own heads. Reading only, nothing run or seen on screen. Four helpers read it; I rechecked the MUST points and a sample of the rest myself, so a "removed as fixed" line can still be wrong here and there. `[#n]` = lives only in that open PR: best fixed there before it joins.

## MUST (3)
1. **Events export writes "No name" for named guests.** src/server/ministry-exports.ts:61 and 68 look names up only among community members. The guest list (#1048) already returns `entry.name`; use that first and drop the lookup.
2. **[#1068] Leaving a course can mean losing it for good, unannounced.** The question only says progress is kept. Joining again is refused once the course has a price (drizzle/0154, `enrol`), or once it is hidden from the person. Say so in the question: src/components/catalog/leave-course.tsx, messages `CatalogPublic.leave.kept`.
3. **[#1037] Last caption lost** if the connection fails just as the album screen closes: src/components/blog/album-panel.tsx:86-99, use-album.ts `run`. Keep the failed text and offer it again. (I first put this on the small list; it is rare, but it is lost text.)

Already solved, only waiting to join: the Bible page colours (final walk MUST) are fixed in #1054.

## DECISIONS (founder or you, before building)
- Volunteers as its own line in the side menu instead of under People (src/lib/unified-navigation.ts:41).
- Churches: distance as a floating list was chosen on purpose (churches-screen.tsx:309-311); drawer or keep? And one form for "Use my location" on phone and computer (269-272, 324).
- Writer's name also on the small article rows? (blocks/article-row.tsx:30)
- Confirm questions on a phone: floating window or drawer? One shared part, decide once (src/components/confirm-dialog.tsx:55).

## 1. Shared look
- Empty events card on Home larger and centred, others one small line: components/home/home-list-card.tsx:45
- Date/person/list buttons shrink to 12px beside 14px fields on phone pages: components/date-field.tsx:59, app/globals.css:85
- Page titles start at different places (different column widths): services-home.tsx:82, livestream-home.tsx:64, ministers/page.tsx:25, requests/page.tsx:36, plan-admin-list.tsx:25, website-hub.tsx:35; personal: account/notes/page.tsx:37, account/welcome/page.tsx:100, discover-frame.tsx:32
- "Open full editor" square: quick-create/use-draft-save.tsx:45, quick-note.tsx:60
- "Next step" square on a computer: next-step/next-step.tsx:61
- Unused ministry part of the appearance form: remove components/appearance-form.tsx and its branch in appearance-panel.tsx:20 (no caller passes a ministry)

## 2. People and requests
- Pickers without "New …": quick-gift.tsx:92, quick-new-task.tsx:62, quick-note.tsx:69, deal-form.tsx:57, task-dialog.tsx:129, add-people.tsx:22, mail/person-link.tsx:36, linked-records.tsx:87 (pass `createNew`, only with the right to create)
- "Do not contact" chip missing for the linked person: social/inbox/inbox-thread.tsx:194, office/mail/mail-thread.tsx:131
- "New person"/"New project" offered to people who may not create: social/inbox/inbox-person-actions.tsx:57, 86. Same file: a retry can make a second project (new key per press)
- Empty QR links: drawing instead of the icon: connect-admin/ministry-links.tsx:69
- Custom fields old look on phone: crm/settings/fields/page.tsx, crm/field-settings.tsx
- Pipelines old table on phone: crm/deals/pipeline-settings.tsx:95-115
- "Refer to another church" full page -> drawer: church-referrals/refer-church-dialog.tsx:106
- Imports phone header only "…" and "+": crm/imports/page.tsx:46-54
- "Forms" twice (top bar and title): crm/forms/forms-list.tsx:168
- "Record permission"/"Record no" square: crm/associations/permission-row.tsx:26
- [#1060] rows and counts still say "Added" after undo: crm/imports/[importId]/page.tsx:53-59
- [#1060] one word, Undo/Undone, not Roll back: messages 2481, 2525, 2590, 2668, 2687, 2696-2698
- [#1060] question buttons square on the computer: crm/imports/import-screen.tsx:227

## 3. Communities
- The answer to your own application is dropped when Communities notices are off; the rule is that a decision on your own request is always told: new migration for `notification_kind_locked` + lib/notice-kinds.ts:13. **Do this one first.**
- Products on the computer: no "Attach products" for the owner: community-products.tsx:21-24
- Community drawers: title left, square X -> shared head: phone/ui.tsx:70-78 (check after #1062)
- Private message report: icons before Warn/Mute/Remove, coloured initials: dm-report-sheet.tsx:54, 65; moderation-panel.tsx:144
- Nameless writer gives "?" on the phone Home: phone/screens.tsx:52
- Blocked person in a left community is not listed and cannot be unblocked (no effect there, by design today): server/account-blocked.ts:17, community_dm_set_block (new migration)
- "List in Discover" -> drawer: discover/my-listings.tsx:59; filter title centred: discover/filter-popover.tsx:47; "Find your next thing" -> "Filters": messages 13854; lone compass: discover/manage/page.tsx:31
- Points empty: square button: communities/[communityId]/points/page.tsx:54
- Forum "…" floats on a phone: forum/forum-actions.tsx:115
- New message full page -> drawer: chat/dm-new-message-dialog.tsx:98
- Channel info three square buttons: chat/channel-info.tsx:69-72; "Tier"/"Tag" coming soon out: chat/channel-sheet.tsx:98-99
- Products and Events subtitles out: phone/products.tsx:77, phone/events.tsx:83; "Gather together" -> "Events": messages 18608, 18616
- About on the computer only one line: about/page.tsx:22-27
- Members page old table on phone: member-list.tsx
- [#1062] main answer button black: moderation-phone.tsx:39; Appeals old card + square Review: moderation-panel.tsx:191-194, 238; search field and search button: 229; "Going" twice: (member)/events/[eventId]/page.tsx
- [#1062/67] one rule for initials: initials-circle.tsx vs lib/community-members.ts:10; "Community updates" square: notification-bell.tsx:50; forum subtitle out: forum/page.tsx
- [#1067] challenge page centred like Points: challenge-detail.tsx:48-53

## 4a. Publish: social, email, newsletter
- New schedule in the shared drawer: social/schedule-manager.tsx:96-107
- Planner opens on the list, drawn is the week: social/planner/page.tsx:27
- "Waiting for you" -> drawer on phone, dialog on computer: social/planner/waiting-sheet.tsx:38
- Date range floating + browser date fields: social/analytics/range-picker.tsx:35-42
- "All schedules" floating and square: social/phone/phone-schedule-menu.tsx:45, 52
- Line around the write box: social/phone/phone-publish.tsx:30; purple dictation button: phone-dictation.tsx:19
- Email on the computer: type and send in the reply box: office/mail/mail-thread.tsx
- Connect cards: drawn empty style, "Connect Gmail"/"Connect Outlook", round, "needs attention" once, no "read live" line on the error: office/mail/mail-connect.tsx:43-79; same button words in office/calendar/calendar-connect.tsx:66
- "Try again"/"Load more" round: office/mail/mail-list.tsx
- Sender old look: newsletter/sender-setup.tsx:145-217
- "Choose a template" -> drawer: newsletter/campaigns-list.tsx:159
- Automations empty: no button on the computer: newsletter/automations-list.tsx:119
- Template preview white strip: newsletter/email-preview.tsx:37
- [#1047] after removing from a list the phone row should say "Removed": newsletter/audience/[[...lens]]/page.tsx:68
- [#1051] dark mode: initials circle (lib/email/render.ts:104), social names (parts/social.ts), season mark turns pink (colour.ts)
- [#1051] merge tags in picture addresses get encoded: render.ts:81-92; warning at 102 KB: inbox-check.ts; "of/on" into messages: parts/giving.ts:22, 25

## 4b. Publish: articles, website, products, store
- Gallery pictures: check the limit for many people on one church wifi: server/public-read-limit.ts:31
- Events block editor: a chosen date after the 50 soonest reads "no longer listed": bio_listed_events (drizzle/0371), new migration
- Draft product accepts an unfinished file through the API (publishing does refuse it): server/free-catalog.ts:275
- Shown name per product file: product-page/file-card.tsx:10, server/catalog-landing.ts:224 (after #1059)
- "Saved" shown before the save is answered: catalog/course-page/save-button.tsx, `keepalive: true`; and tests/e2e/product-landing.spec.ts:242 waits for the POST
- "Who can open this" full page, choice cut: catalog/access-dialog.tsx:36, 44
- Store tools tall on a tablet: store/store-tools.tsx:21-24
- File tile colour by kind: product-page/owned-files.tsx:138, file-card.tsx:6
- Review: drawer everywhere, stars above the text, tapped stars orange, tile 4px too far in: landing/review-form.tsx:43-76, landing/star-rating.tsx:40
- Ministry card alone without heading: product-page/product-desktop.tsx:61-69
- Album "Done" black: blog/album-panel.tsx:118; question buttons full width on the computer: names-question.tsx
- Album reads new pictures one by one (speed): server/blog-album.ts:68
- [#1065] closed sign-up page without picture: newsletter/hosted-signup.tsx; name the closed form: link-in-bio/bio-message-form.tsx

## 5. Projects and money
- "Return to draft"/"back in draft" -> Planning: messages 11410-11418
- Home: a project task should name its project and open the task: server/home-overview.ts:161, home/page.tsx:138-141
- Limit of 100 task lists also counts hidden lists of archived projects: server/task-projects.ts:25
- Discard loose under draft cards: campaigns/drafts-list.tsx:66
- Projects empty and Recurring gifts empty: no button on the computer: campaign-phone-list.tsx:105, recurring-givers.tsx:391
- Fundraiser page empty grey box: fundraising/fundraising-detail.tsx:63
- Ways to give: preview circle in another colour than the page: giving/ways-to-give-manager.tsx:140
- Task lists empty: drawing, round buttons: crm/tasks/task-lists.tsx
- Bank statement import old look (check what #1061 leaves): giving/statement-import.tsx
- [#1061] only 100 waiting payments shown, nothing says so, and "Discard all" takes those 100: statement-import.tsx:73, 137, server/giving-statements.ts:18
- [#1061] "bank transfer" twice: 207; columns row loses its arrow: 155
- [#1055] several "Invited" look alike when withdrawing: teams-step.tsx:30; one set of tool icons: wizard-icons.tsx:32-38; "New project" alone on a line: drafts/page.tsx:37-40
- [#1054] shared document: Share as a button: docs/shared-doc-actions.tsx:12-26

## 6. Events and services
- Event covers: check the limit for many people on one church wifi: server/public-read-limit.ts:33
- Shift reminder stays in notices after a decline: server/notification-feed.ts:45
- Invitation to a team of an archived project still accepted by the server: server/serving.ts:131
- Reminder switch for volunteers who are not members: serving/my-serving.tsx + notification_mutes policy (new migration)
- "Mark as going" past the seats says nothing: check-in-view.tsx, drizzle/0424
- "Seat: Active" beside "Not going": events/roster-table.tsx:26; nameless guest "NN": roster-table.tsx:34, check-in-view.tsx; long name without "…": check-in-view.tsx
- Version choice says the state twice: events/check-in/conflict-dialog.tsx
- "From <ministry>" above the words: events/my-registration.tsx:47
- "New team" square when empty: volunteers/teams.tsx:56
- Services: browser field for "Starts": services/service-editor.tsx:318; no button when empty: services-home.tsx:113

## 7. Personal app
- Verse numbers 11.6px: bible/chapter-text.tsx:47; Plans title and search into the header: bible/plans/plans-screen.tsx:185-196; "Saved" or "Bookmarks", one name: messages 18483, lib/navigation.ts:574
- Activity: arrow, and the note's own title: home/activity-list.tsx:11, account/activity/page.tsx:64
- Purchases and Resources grey icons: account/purchases/page.tsx:33, library/resource-parts.tsx:11; two chip rows: library/library-list.tsx:22, resources-list.tsx:40; Library on the computer old: account/learning/page.tsx:56
- Notes: header band and round buttons: notes/note-editor.tsx:195; "Write" as placeholder on a phone: same file
- Ministers: filter button round: ministers/minister-directory.tsx:142; profile form old look: minister-profile-form.tsx:99-155
- Old /account/profile beside the Settings profile: send on, keep "Your ministries": account/profile/page.tsx
- Connect > Communities four boxes: account/communities/page.tsx:118-146
- Long email cut in the account drawer: phone-nav/phone-header.tsx:151
- Round buttons: account/help/page.tsx:20, catalog/lesson-progress.tsx:70, personal/pin-button.tsx, home/personal-home-body.tsx:149 (Done, black); ministry-home-body.tsx:177
- [#1068] "…" on the computer square: catalog/leave-course.tsx
- [#1054] church page buttons (church-page.tsx:50) and Bible text size buttons (reader-settings.tsx:48) round

## 8. Settings and staff
- Notices: no switch on "Always on" rows, colour tiles, "Serving" -> "Volunteers": notifications/notice-kind-switches.tsx, messages `kindSettings.groups.volunteers`
- Loading Connections: row shape instead of a grey block: settings/screens/social-networks.tsx:35
- "Accept ownership" as main button: settings/screens/members-screens.tsx:246
- Privacy requests "New request" square: crm/privacy-requests.tsx:62
- Settings card: shared initials colours: phone-nav/phone-header.tsx:36; Blocked people empty: drawing: settings/blocked-screen.tsx:40
- PDF shows a folder icon: files/files-table.tsx:89
- Test: people-features.spec.ts:76 should hold the first PATCH, not the first request
- Words "Synthetic"/"Harbour" in test pictures: tests/e2e/helpers/follow-up.ts:29 and others
- [#1035] preview says "ready" where Join says "closed": drizzle/0416:36-39; [#1054] closed invitation drawing says "404"
- [#1043] handle on the terms question that cannot be swiped: phone-sheet.tsx:26; cookies harvest-tz and harvest-narrow in the privacy text
- [#1053] staff referral review: "check again" step
- [#1058] "Download my data" doesn't mention report pictures: drizzle/0421:317; staff cannot remove the report's own text: 246-257; same picture stored twice after a retry: server/help.ts addPicture
- [#1063] sent screen in the middle (help-sent.tsx:9), orange tile (help-screens.tsx:46), blue "Working on it" (help-parts.tsx:16), orange date chip (help-news.tsx:59), real mark (help-reports.tsx:67), Terms link (help-screens.tsx:43), "About Harvest" out (:44)
- [#1065] date as "Dec 25": server/plan-intake-notices.ts; "Just now" not on its own line: notification-sheet.tsx:39
- [#1071] "Blocked", "Check again", plain words: messages 615, 620, 629, 644, 648, 6017, 12723; type as a word: files/file-detail.tsx:40; own icon on phone: files-table.tsx

## CAN ONLY BE JUDGED ON SCREEN (for the UI reviewer, not a builder job yet)
People at 1024 on one line (list-toolbar.tsx) · early tap on Edit details after Settings · gap above the first date in email · empty progress bar at 0 tasks · receipt screen · "two buttons" in social draft · rule window grey text · article editor phone Next at the edge and 16px too tall · PDF "1 page" vs "1 of 24" · long number in ministry details · Organizations (UI walk 8) · Churches map tiles dark, chips, location button, map frame · Churches in the rail at 900px · newsletter list 40px band on tablet · Volunteers switch dark · Bible versions spacing, Bible tabs · "Contact support" breaking · dark cover titles (#1059) · album thumbnail and "Saved." on phone (#1037) · event date on phone (#1062) · imports history box (#1060) · closed QR line (#1065) · #1055 field labels · FollowSystemTheme at 390 in the ministry app (code is in, no test) · all of "NOT SEEN": import status, project draft, five audience lists, new product choice, joined communities, new reading plan, event edit, event guest list.
Also: names in full15.sh (not in the repo) and build memory before main.

## REMOVED
- Fixed: about 90 points, among them headers 768-1023 (in #1042; the join must keep the lower side of the conflict in globals.css:619-639), ci.yml halves and gate job, u07 waiting list, two Homes at once, Add expense, article share, Team screen, Bible reminder time, #1042 read-back, follow device light/dark, own team's product reviews.
- Behind ads, Storage or a real provider: new ad, ad rule, lead form, ads overview, "Connect social accounts" words in Ads, sealed credential (#994), queued website copy, removing a blocked file. Keep these in a separate "before switching on" list; the credential and website ones matter then.
- Covered by open PRs: New project (#1055), Import people (#1060), Points (#1062/#1067).
- Double points joined.

## Walk part 2: ministry app on the phone (People, Connect, Inbox, Calendar)

- Organizations still has the old computer table in a box: blue "Add organization" touches the box edge, four small square buttons, rows of uneven height. Should look like People (header search + •••, plain rows). src/components/crm/list-page.tsx, list-toolbar.tsx
- "No domain" under every organization says nothing: leave it out. src/components/crm/list-row-summary.tsx
- Person and organization page: grey initials circle, the list has coloured ones. Use InitialsCircle.
- "Link person" / "Choose a person" is a small floating list; in an organization it sticks to the left screen edge, in New privacy request it covers the drawer title. Use a drawer on the phone. src/components/crm/record-picker.tsx
- Project > Add an event: the floating list is as wide as the screen and long names are cut off at the edge. Same file/kind of picker.
- Imports: title says "People", ••• stands alone without search, dashed box, small square blue button. src/components/crm/imports
- Pipelines: old look (small square blue button + ••• above the chips, count floating lower), empty state in a box with a second same button. src/components/crm/deals/deal-toolbar.tsx
- Add journey card: "At least one is required" is at the bottom out of sight and the button is active; and content shows through under the main button at the bottom edge. src/components/crm/deals/deal-form.tsx
- Person > Activity: "Add note" small, square, blue; not like other main buttons.

**Tasks / reports**

- Ministry overview: long grey text with "CRM tasks", "Connect follow-up cases", "source evidence expired". Shorten to one plain line. src/components/crm/reports/reports-phone-unified.tsx

**Connect**

- Referrals: old look (small square blue button, boxed empty card). src/components/church-referrals/referral-sent-list.tsx, refer-church-button.tsx
- "Refer to another church" and "Assign people" fill the whole screen instead of a drawer up to 80%. src/components/church-referrals/refer-church-dialog.tsx, src/components/volunteers/assign-dialog.tsx
- QR codes and links: empty screen without its one main button ("New link").
- Follow-up case: tapping "Assign" already writes "Case updated" / "Waiting for someone" before anyone is chosen. Write only after choosing. src/components/connect-admin/follow-up-case-view.tsx:76. In that drawer the "Assign" button is small on the left, should be full width.
- Follow-up case •••: red "Withdraw" stands first; dangerous row goes last. Same file.
- Follow-up •••: "Open cases" is a boxed button among plain rows.

**Teams / services**

- Shift page with nobody: no "Assign people" button on the page, only in •••. src/components/volunteers/shift-sheet.tsx
- Shift rows: team name missing, and "1 missing" sits on its own line so rows are very high. src/components/volunteers/rota.tsx
- Volunteers "Away": ••• is gone while the other tabs mostly have it; fine if meant.
- Empty service shows "Starts 9:00 AM / Ends 9:00 AM": hide "Ends" until there is a part. src/components/services/service-editor.tsx:230
- New service: date in browser style "02/21/2027, 09:00 AM", elsewhere "Dec 26, 2026" + time. Same in Project > New milestone.

**Inbox**

- Comments: every row is headed "Comment", never who wrote it. If the name is known, show it. src/components/social/inbox/inbox-thread.tsx:308
- Filters drawer: title left, capital headings CHANNELS / TYPE, unlike all other drawers. src/components/social/inbox/inbox-filters.tsx
- Conversation •••: chosen person marked with a blue dot, elsewhere a check mark. src/components/social/inbox/inbox-team.tsx
- Inbox settings: page still titled "Inbox" with a "Back to inbox" button in the page and the bottom bar; should be a detail page with arrow + own title. src/components/social/inbox/inbox-settings.tsx

**Calendar / events**

- Events list: published first, then drafts, so Dec 26 comes after Jan 12. Sort by date.
- Event page: no header band, two loose buttons at the top. 
- Guests / Check-in: the chips touch the curved header, no space above. "Scan pass" small and square.
- Events month: "Select a day" although today is marked; show today's events at once. Week starts Sunday here, Monday in Volunteers > Away.
- Privacy requests, Follow-up, Waiting headers are a little taller than Person, Task lists, Volunteers (68 vs 60px).

## Walk part 1: personal app on the phone

- Application settings of Bible, Library, Notes, Saved, Prayer, Churches, Serving open an empty "Coming soon" page: hide the row (components/personal/application-settings.ts)
- Bible > Versions and Languages: first row sits under the header without space (app/bible/versions)
- Bible: the three tabs sit in the header on Read, below it on Plans and Saved; Plans has an extra big title and its own search button (app/bible/plans)
- Bible: tab says "Saved", the title menu says "Bookmarks"
- Activity: rows are called "Note" instead of the note's title (server/personal-activity.ts)
- Churches: chips stand lower and tighter than on other lists, the location button touches them; first moment shows an empty map frame before the list
- Ministers: the filter button is stuck to the search field, elsewhere it stands apart
- Minister profile: old form look (boxed radio buttons, square Preview/Save) (components/ministers/minister-profile-form.tsx)
- Direct page /account/profile: old look beside Settings > Profile; one of the two is enough
- Settings > Profile: initials circle grey, in the header brown
- Settings: Blocked people empty is one bare line instead of the empty drawing
- Settings > Help and support: "Contact support" breaks into two lines
- Community drawers (search, members, rules, invite, event): title at the left and square buttons; all others centred and round (components/communities)
- "Copy invite path": "Copy invite link" (messages en.json:18461)
- Community Overview/About without a photo: empty grey area; the public page has the landscape
- Community event page: old look, small square "Add to calendar" and "Add a note"
- Community members page: old card with Role/Joined; the Members drawer looks right
- Community > Classroom empty: drawing inside a second card
- New channel: "Tier (coming soon)" and "Tag (coming soon)" in the choices
- Lesson notes and note drawer: square "Save note"; "Save bookmark" is a grey pill between plain rows
- Customize Home: "Done" is blue and square, elsewhere black and round
- "…" menus that turn into a drawer ("First steps", "More actions" in Resources) do not dim the page behind
- "Write, or press '/' for commands" in Notes on a phone: say "Write"

## Walk part 3: Publish, Manage and Settings on the phone

**Giving and finance**
- Finance lists every gift as "Gift, Income"; show the giver's name as Gifts does. src/components/giving (ledger list)
- Receipts: old look (box, small square blue "Save", label twice). Import statement: title "Giving", browser file field, small square button.
- Recurring gifts: in ••• "Not recorded yet / Settled / Ended" have no icons; "Record gift" buttons square.
- Project budget: page titled only "Finance"; project name cut without dots.
- Fundraiser page: two empty grey pictures above each other; long page of old form fields; ••• "Open" and "Archive" without icons.
- Pledge drawer: "Open fundraiser" stands above the main button; main button first.
- Pledges and Givers rows sit in cards, Gifts and Fundraising are plain rows: one of the two.

**Store, courses, files, docs**
- Course, "List in Discover": for a second or more it says "Publish it as Listed" with the switch blocked although the course is published; then it corrects itself. Show nothing until loaded. src/components/discover/list-in-discover.tsx:58
- Course page: "Loading authors" with the initials "LA" while loading. Leave empty.
- Files: every file has a folder icon in the list (right in the grid view); "text/plain" and "5.3 KiB" are computer words: "Text", "5 KB". The file page has a bare arrow, no header band.
- Store "Your access" and Analytics inside Store look like the older design; Analytics "Shown from 5 people" stands alone, unclear.
- Doc settings: "Apply a template", "Mark doc as wiki" fine, but "Share / Export" with a slash: "Share or export".

**Social**
- Social accounts: first card touches the header, no space above. "Add test account" is a window in the middle, not a drawer (only with test accounts).
- Reports, social: account chips fill five lines before anything is shown; put them in one row that scrolls. Date range is a floating box with browser date fields: drawer.
- Publish: "All schedu..." cut.
- Automatic message: rows of choices with blue frames; rule is one soft card with check marks. Red frame on empty fields before anything was typed. "New rule / Auto-DM / automatic message" are three words for one thing.

**Newsletter, website**
- Audience: old look (square boxes, lists with ••• beside them, "Save as group" grey), title "People". src/components/newsletter (audience)
- Sender: old look, small square buttons.
- New sign-up form: a long list name runs out of the screen. Let it break.
- Reading plans: ••• opens an empty drawer; remove it. New plan: old fields, square buttons, "Save the plan to add a cover".
- Livestream: gap between "No livestreams yet" and its button is larger than elsewhere; picture is the one for lists (#1051's join already has the right one).
- Website > Pages says "Journal", the menu says "Blog": one word.
- Your page: "Loading" in Ministry details for a moment; "What visitors will see" and "Add a profile photo" fine.

**Settings**
- Email address, Community profiles: old fields and square buttons.
- Purchases and receipts opens a screen with one row of the same name: open the target directly.
- Members, Referrals: letters in different circles (brown gradient, grey square); use the one standard. In light the letter on brown is hard to see.
- Church network, Referrals, Automatic steps: "Loading" as plain text or grey boxes on grey that are nearly invisible in light.
- Main buttons in Settings are square-ish ("Invite member"), elsewhere round.
- Module setup > Events, Courses, Store, Files: every row "Coming soon" behind "4 options". Your rule keeps the rows; but say "Coming soon" already on the outer row, so nobody goes in for nothing.
- "Flag inactive CRM records": "Flag inactive people".

## Walk part 4: the computer

**Money and facts**
1. Project budget shows "$0" and "USD" in a ministry whose money is in euro, until the project has its first amount: fall back to the ministry's currency. src/server/campaign-budget.ts:98, src/server/campaign-money.ts:42
2. Notifications: "Expected 2026-11-26, not recorded yet" shows a raw date. messages/en.json:16899 and its caller
3. Files: "5.3 KiB" should read "5 KB". src/lib/files-screen.ts
4. Store analytics: "Enrolments" is British spelling, the rest is American. messages/en.json:18240

**Cut off or hard to find**
5. At 1024 the Docs list hides the star and the ••• behind a sideways scroll inside the table, and Content hides Status and Date the same way: let the title column shrink. src/components/docs/docs-screen.tsx, src/components/content/content-list.tsx
6. Content: a long title is cut without "…", at 1440 too. src/components/content/content-list.tsx
7. Finance chart: some month names drop out (Nov at 1440; Jan, Mar, May, Sep, Nov at 1024). src/components/giving/ledger-charts.tsx
8. Settings > Referrals: nothing shows that the people can be ticked until one is; show an empty circle. src/components/settings/referral-liaisons-panel.tsx
9. Personal app: the ministry can be reached only through Profile > Your ministries; the icon rail has no way back. At 900px height Churches is half hidden in the rail. src/components/shell/free-member-shell.tsx

**Same thing drawn differently**
10. Main button: round on Services, Volunteers, Gifts, Pledges, Newsletter, Fundraising, event Edit; square corners on People, Tasks, Events, Docs, Courses, Blog, QR codes and others. One shape.
11. Back arrow sits top right beside ••• on Reading plans, Store, Your access and Store analytics; everywhere else it is left of the title.
12. Path at the top: Requests says "Ministries", the planner opened from Publish says only "Publish", Auto-DM sits under Manage. src/lib/navigation.ts
13. Waiting has chips to Follow-up, Links, Responses and Referrals; those four pages do not have them. src/app/workspaces/[tenantId]/connect/*
14. Audience: the chosen chip is blue with a border, all other chips are grey.
15. Import bank statement: the browser's own "Choose File" field; use our upload box. src/components/giving/statement-import.tsx
16. Fundraising campaign without a photo: plain grey box instead of the calm landscape. src/components/fundraising/fundraising-detail.tsx
17. First-time empty pages with a small icon in a frame instead of the drawing and one button: QR codes and links, Responses, Follow-up (says "Open cases…" but the action is inside •••), Imports, Pipelines, Privacy requests, personal Churches. Automations has the drawing but no button.
18. Draft campaign: the blue button says only "Open"; "Open campaign" is clearer. src/components/fundraising/fundraising-detail.tsx
19. Email: two buttons both say "Connect", only the logo tells them apart; write Gmail and Outlook.
20. Search with no result: axe reports an empty result list (aria-required-children).

## Decided by the orchestrator, 26 December 2026
- Volunteers stays under People in the side menu.
- Churches: on a phone distance opens as a drawer like every other filter; one shared form for "Use my location".
- The writer's name stays off the small article rows; it is on the article itself.
- Confirm questions stay a centred window on every screen, with round full-width buttons on a phone.
- Lists of gifts, pledges, givers and fundraisers: rows in cards, like the approved giving screens; one shared row.
- One word each: "Blog" (never "Journal"), "Automatic message" (never "rule" or "Auto-DM" as a title), "Automatic messages" for the list.
- Old-looking screens found in part 3 (receipts, import a statement, fundraiser page, store access, audience, sender, reading plan, email address, community profiles): same shared fields, drawers and round buttons as the approved screens; no new design.
- "Coming soon" belongs on the outer Settings row when everything behind it is not there yet.
- One shape for the one main button of a page on the computer: round, as in the approved drawings (shared button, not page by page). Small buttons inside a page keep their shape.
- The Back arrow stands left of the title everywhere.
- Waiting keeps its chips; the four pages behind them get the same chip row.
- Personal app on the computer: the ministry switcher is reachable from the rail; the rail scrolls when the window is low.
- First-time empty pages: the approved drawings with one button; no new drawings.
