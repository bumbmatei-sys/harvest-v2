# End list: small points fixed once, in one round

Working list for the finish plan. Nothing here loses data, shows wrong information or leaves a person stuck; those are fixed at once. Step 2 checks every line against ui-rework, step 3 splits what is left by area.


## Already being done by others
- Serving marked in desktop menu -> B1 (#884). Dark empty tick boxes -> B11 (PR B). Free app Settings Back -> B5 in #866. Dark focus ring glass -> B6 in #867.
## B2 personal app
## B5 ministry tools
- People at 1024: kind chips push filter/sort/columns to 2nd line (list-page.tsx) SENT
- Person history "You Marked as Member" lower case SENT
- "Campaign"/"Whole campaign" in project Tasks tab if B4's words PR doesn't take it SENT
## B6 shared look
## B7 settings, content, editors
- Store menu mark (#881 b8390515 maybe done) SENT; Close keyboard visible SENT; Notes tick box smaller than Docs SENT
- B7: #882 hidden h1 on phone Home doubles 'Welcome to Harvest' for screen readers (use 'Home')
- RULE: no dead ends. "we should not restrict the user. if there are none created ... let them create one on the spot and publish it ... remove all frictions." Page builder: B10 (forms, sign-up, all record blocks; publishes together with the page). Other pickers: B7 makes list -> B7 content / B5 money, events, projects, people.
- B8/B6: empty ministry Home: 'No upcoming events' larger+centred, others one small line left
- B6/B8: home-pins.ts pinToHome() count inside the lock (#887)
- B11: crm/deals/[dealId]/page.tsx clock sits higher than text
- B7: Activate dialog says 'back to draft' while status is Planning (messages/en.json CampaignWizard.activate)
- B5: Projects 1024-1279 list/cards switch to right edge (campaign-phone-list.tsx)
- B7: remove unused ministry parts of AppearanceForm/ThemePicker (appearance-picker.tsx) if no user left
- churches filter chips as links (?show=) so an early tap isn't lost (B2)
- B6: phone Churches with list open: two chip rows + 'Use my location' before first church; make it one row/compact (from UI on #910).
- (B3, with social A) "Connect an account" one name everywhere; loading row in Connections pop-up; New schedule/Schedule post sheets use shared drawer look; Rule: grey text above the button shorter. From UI on #916.
- (B3, email slice) computer: type and send reply directly in the reply box, as in the drawing
- (B6, early taps) tap on Edit details right after closing Settings (router.refresh) opens nothing; #889 save-bar-dock spec retries around it
- EMAIL (after #913, Builder 3's email PR): Connect / Reconnect / "needs attention" cards still old look: drawn empty style, round 48px buttons with "Connect Gmail"/"Connect Outlook", no "Messages are read live" line on the error card, message said once; "Try again"/"Load more" round 44px; empty inbox: Option A drawing; gap above first date after the notice.
- (B11->B6 later) #911: create-link-dialog createCampaign new key when name changes; submit() ignore second submit; inbox-person-actions New person/New project by create right.
- [after pkg 4 join: #899+#901+#906] project screens: desktop "Next step" floats alone on a row -> same row as Back/•••; "0 of 0 tasks completed · 0%" -> "No tasks yet" without bar; New event from a project uses shared drawer look (centered title, round X, DateField); person/gift ••• on phone = drawer rows; report "Send to review" 48px round; receipts look comes with B1's ministry-tools. Test words "Synthetic"/"Harbour" out of pictures.
- [#900, for B13's next PR] "Source changed" drawer: spacing so label+text pairs belong together (8px inside, 20px between), old text struck through softly like the drawing; X round (via #906); social draft: two buttons full width on phone.
- [B1 new-project rebuild] wizard words Campaign Type/Features/fundraising/setup -> Project
- [B8, services B] My serving: switch for volunteer reminders for non-members
- [B6] globals.css: opted-out drawer still gets 20px X + phone position
- [B8, services B] own application answer always on (0207 gate + mutes)
- [B8, services B] notification switches phone: 'Always on' cut to 'Alw...'; put it under the name (2 lines) and no switch; group icons soft color tiles as elsewhere
- [B8, services B] notification group 'Serving' -> 'Volunteers' in the ministry (same word as the area switch)
- [B8, services 0339] a muted community must still send warnings about yourself (community_notify, 0041), test
- Email computer dark: chosen folder (Inbox) barely visible in sidebar; give it the same selected tone as light. (after #913)
- inviteToServe archived project -> B5 after pkg 4.
- Livestream ministry list: empty 'Past livestreams' still small old icon -> Option A drawing; set-up preview: Prayer/Notes/Give no visible button shape (B8 later)
- Legal pages (B7): cookie harvest-tz in the privacy text's cookie list
- Churches computer Filters window: centered title, round X, pill buttons (after #906) + 'Use my location' link vs chip circle
- Bible plan reminder time: input is disabled={busy} while saving (settings-screen.tsx:58): a disabled focused field loses focus without blur → typed time may never be saved. Cure: never disable while saving, queue the last value. (possible real cause of reading-plans red) → B9/B6 after pkg 3
- event-cover + gallery read limit per address = church wifi: into Sunday limits list (B9)
- rail personal computer shows Communities (not in fixed rail list) -> find who adds it
- #969 (after merge, B6 "Dead ends" PR): Add expense in Finance on the computer still the old form (ledger-screen.tsx: use QuickExpense, one form for both); New team: Save grey while name empty; New fundraising campaign: label "Summary" size.
#977 leftovers (B7 community small list): phone reports tile red + speech bubble (moderation-panel.tsx); icons before Warn/Mute/Remove (dm-report-sheet.tsx); event-communities.tsx: "N members" line, "New community" blue, visible row lines; soft colour initials in all three; community menu phone: new drawer head (centered title, round X).
- ways to give: preview on the computer shows a blue initials circle, the published page a teal one (same ministry); should match
- two Home pages opened at once can overwrite each other's finished steps (#980)
- New event from a project, 1440x900: 'Open full editor' cut at window bottom until scroll.
- #978: 'Also publish to' heading empty when no website offered (external-blog-section.tsx); share icon = box with arrow as on course/published page → B3 with Publish drawer PR.
- writer name in articles block/list once #978 merged (own yes) → B10
- campaign-report.tsx: 21st file is uploaded+linked though only 'full' shown → say added to project (B13)
- my-registration.tsx cancelled: 'From <ministry>' above the words
- Team screen phone (Welcome team): old look, empty row above 'Next serving', square buttons; project page on phone has no title in header
- #992 computer: 'Download answers' button should be round like the others
- opened post by nameless member: '?' vs 'M' in list
- settings-screens-ministry: last change lost when leaving the page at once (old bug; #983 test waits)
- #988 phone row with 'Called, no answer' cuts 'Ruth Cole, Just now'
- #996 followup_offers_waiting: takes newest 200 before filtering own cases → filter first
- project report: ••• in the report card sits ~22px inside the card's right content edge → align
- u07-invite-wait.spec.ts:29 waits 5 s; once red on cold start (cause unproven) → look first if CI red
- MUST BEFORE MAIN: ci.yml: halves "migrations and RLS 1/2"+"2/2" plus gate job named "migrations and RLS" (needs both, if: always(), fail unless both success, same draft condition) because main's ruleset only requires "migrations and RLS". Then update full15.sh names. Also docs/setup/ci-final-review.md:8.
- #996 waiting-list.tsx Back → /home (B13 told by UI reviewer).
- READINESS: Vercel preview builds run out of memory now and then (#984 ba041fb7, fe3dc83d); hosting is Cloudflare and CI build is green, so not blocking; check Worker/CI build memory headroom before main.
FIX QUEUE: #995 events block: a repeating event should say how it repeats (12:00 PM · Every Saturday)
#984 senior: src/app/platform/page.tsx:32 ask linkInBioEnabled(); /platform access test (404 visitor/non-staff, no admin rows for reviewer); campaigns/accept-invitation.tsx:31 catch failed sign-out
BEFORE REAL SOCIAL PROVIDER ON: decide when sealed credential is wiped after removal; reconnect between claim and provider call can be hit by late removal (#994)
#995: bio_listed_events stops at 50 soonest; a chosen later date can read as no longer listed in the editor
#995: cancelling the one chosen date removes the whole series from the events block though later dates go on (server/link-in-bio.ts publicMinistryEvent; 'was' in migration) → B10 next
#994 phone: Social accounts header ~7px off in height and lighter title than Waiting: use the shared phone header (accounts-board.tsx)
account-menu.tsx: remove the 'Coming soon' badge on Upgrade (row works; plan page says it) + test (B6)
- BEFORE REAL WEBSITE CONNECTION: publish-drawer.tsx + server request: queued copy can't be re-sent, moving the article time in that window sends old time → replace the queued request.
- task lists: 100 limit also counts hidden campaign department lists.
- blog-editor.tsx phone: Next touches the bottom edge, page ~16px too tall (B3 next PR).
- #1015: 'Do not contact' chip in social inbox header/email recipient (needs small read); two consent error messages still say opt-in
- free-catalog.ts:275 draft product accepts status 'sample' file via API; reader '1 page' vs '1 of 24'
- blocked person in a left community not listed / can't be unblocked (#1021)
- #1005 reminder sent before a decline stays in notices until taken off shift
- MUST before main: 768-1023 ten screens show two headers; one shared fix (#1022 has the rule) → assign B6 after newsletter list
- Community Products computer empty: owner lacks Attach products; Manage products drawer title left
## UI WALK ministry app f36cc082 (25 Dec 15:08) MUST assigned: 1 New project→B8; 2,3 import people/bank statement→B12; 4 new ad+rule, 9 points→B7; 5,6 tablet,10 QR empty,11 round buttons→B6; 7 New course/product→B10; 8 Organizations→B13
SMALL phone (unassigned): Custom fields, Pipelines, Sender old look; campaigns/drafts loose Discard under cards; date/person/list fields 12px beside 14px; floating boxes instead of drawers: date range Social analytics, "All schedules" Social, New lead form, Discard draft; full page instead of drawer: Who can open this (choice cut), List in Discover, Refer to another church, Choose a template; Discover filters title left + "Find your next thing" instead of "Filters"; browser date fields Services Starts, Social analytics From/To; Imports header only "..."; discover/manage lone compass; social/publish line around box, square All schedules; mail two "Connect" buttons, name service; newsletter stats "Not counted" too large; Store tools six tall empty tiles tablet; New post purple dictation button not drawn; Files PDF shows folder icon; Fundraiser page large empty grey box; Ministry details long number cut
SMALL computer: titles not on one line (Services, Ministers, Requests, Livestream, Pages, Reading plans); planner opens on List, drawn Week (phone too); Forms "Forms" twice; empty screens differ box/button (Projects, Recurring gifts, Automations, Services, Points)
NOT SEEN: import status, project draft, ads overview, five audience lists, new product choice, joined communities, new reading plan, event edit, event guest list
- #1016 waiting-sheet.tsx: phone full page → drawer centred title; computer side panel → dialog (B3 follow-up PR)
PERSONAL WALK small list (UI reviewer 25 Dec): Bible verse numbers 11.6px; Bible Plans title/search in page; Activity rows no arrow; Purchases + Library>Resources grey icons, two chip rows; Note page header no band/round; Help square mail button; Churches dark map light grey (check real tiles); Distance + forum ... floating lists; Write a review/New message full page; Channel info 3 square buttons; community Products/Events subtitles + "Gather together"; community cover grey → CalmCover; Classroom card around empty; long emails cut in account drawer. Computer: titles start at different places; Connect>Communities four boxes; Library old dashboard; Community About one line; Churches half hidden in rail at 900px. #1026: Event line arrives late (load with page).
21:28Z #1023 UI OK a8df0b86; decision: own team cannot review own products (server too); B13 one push after senior; then UI difference only. File tile colors per kind → fixqueue
- #1022/#1015 person page: "Record permission"/"Record no" square bordered buttons → round
- Volunteers page: side menu marks People (no line of its own)
- event page computer: Next step square beside round Edit
- product page: review stars dark brown in light, drawn orange (B13 small PR)
- product page (B13 small PR): review window: stars above the text field, text second; Write a review tile 4px further in than the file rows
- Privacy requests on the computer: "New request" is square (UI, pkg 11).
- Home "My work": a project task doesn't name its project; tapping the task's name opens the project's Overview, not the task/Tasks tab (UI, pkg 11).
- Newsletter list on a tablet: empty band ~40px between header and search (UI #1032). Livestream empty screen: use the live drawing.
- Newsletter list tablet: template previews don't fill their frame (white strip right); to B6 with new email look.
- ministry-exports.ts events export: use roster names once #1034+#1048 in
- #1047 phone: after removing a person from a list the row should say 'Removed' like the computer (package 13 follow-up)
- #1042: ministry-screens.tsx PeopleFeatureSwitches: read-back overwrites a switch pressed meanwhile; skip setShown when something was chosen since opening (B6 U03 small PR)
- #1035: preview can say "ready" where Join answers "closed" (already owner / admin by inviter who may not manage admins)
- product file shown name = uploaded file name -> owner can rename a file on the product (B13, after #1059); product-landing.spec.ts:246 wait for POST before reload (B13)
- (P12 UI) Volunteers switch dark: chosen part hard to see (check after #1042); "New team" and "New list" square when empty -> round; Task lists empty: drawing instead of icon; "Waiting for you" phone -> drawer.
- (#1061) drawer line says "bank transfer" twice.
- (#1048) no-name guest shows initials "NN"; long name in Check-in cut without "…"; "Seat: Active" beside "Not going"; "Mark as going" past seats without a word.
- (#1063 Help) "Done" as grey round button and the sent screen in the middle as drawn; "Write to us" icon in orange tile; status "Working on it" blue; date chip in Known issues orange; Harvest wheat in the conversation is an outline icon -> the real mark; "Terms and privacy" opens the legal pages after #1043, "About Harvest" row out.
- (#1062 UI) phone moderation Remove/Approve blue -> black as drawn; Appeals old card + small square "Review"; Members search field AND search button; event page says "Going" three times; "Monday, December 28" breaks on phone; podium initials PA vs PM for long names.
- (#1037 UI) album "Done" blue; question on computer round full-width buttons; block drawer report thumbnail empty; "Saved." covers first album row on phone.
- (#1061) more than 100 waiting payments: only 100 shown and nothing says so; "Discard all" takes only those 100.
- (#1060/61 UI) after undo rows still "67 Added"; one word: Undo/Undone vs Roll back/Rolled back; that question square buttons; Imports history on phone old square box with empty header; statement column row no arrow; page numbers 36px on phone.
- (#1059) ministry card alone at left without heading when nothing else; dark cover titles weak in dark mode.
- (#1054) closed invitation drawing says "404"; church page buttons square on computer; shared document "…"/More holds only Share -> Share as button; Bible text-size buttons square.
- (#1051) initials circle in quote white in dark; social names with blocked pictures in dark; season round mark pink in dark.
- (#1062/67) challenge page left vs Points centered on computer; "Community updates" square button; phone forum still has subtitle.
- (REAL, small, one line) phone app shell: app open while the phone switches light/dark does not follow (listener only in ThemeToggle = desktop sidebar). Mount <FollowSystemTheme/> in app-shell + personal shell; test at 390.
- "Open full editor" under Save draft square beside round button (quick create).
- #1055: field labels smaller/lighter than drawn; tool icons Tasks/Volunteers/Outreach differ; Drafts "New project" alone on its line.
- #1065: notice dates 2026-12-25 -> Dec 25; closed sign-up page empty without picture; QR closed line touches card; bio line name the closed form; "Just now" own line.
- #1043: grab handle on the terms question that cannot be swiped away -> remove.
- #1068: leave question square buttons on phone -> round; "…" on computer square -> round.
- #1068 say that a priced/hidden course cannot be rejoined; #1051 merge tags in picture URLs encoded, 102 KB warning, "of/on" hard-coded; #1058 staff remove report text, pictures mentioned in download, same picture twice; #1053 first set-up needs link, church referral review "check again".
- #1064 "Accept ownership" main button; version choice says state twice.
- #1037 saveAlbum reads up to 50 pictures of 10 MB one by one (speed).
- #1037 last caption dropped if connection fails exactly while album screen closes.
- #1071 "Blocked" instead of "Quarantined" everywhere; "Public uploads stay quarantined…" plain words; "Check again" not "Retry verification"; blocked file removable; no "text/plain" as type; phone file icon not a folder.
## Final walk part 1 (personal phone, ea62bed5) — UI reviewer, pictures on their machine walk1/
- MUST Bible T drawer: page colour tiles broken: reader-settings.tsx:67 RadioGroup data-form-plain (globals.css:516-526)
- Personal app settings rows to "Coming soon": hide (application-settings.ts); Bible versions first row spacing; Bible tabs place/Plans title/search; "Saved" vs "Bookmarks"; Activity rows note's title; Churches chips/location button/empty map frame first; Ministers filter button; minister profile form old look; /account/profile old duplicate; Settings profile initials colour; Blocked people empty drawing; "Contact support" breaks; community drawers centred title+round; "Copy invite link"; community overview without photo empty grey; community event page old look (in #1062?); members page old card; Classroom empty double card; New channel Tier/Tag coming soon out; Save note round, Save bookmark; Customize Home Done black round; "…" menus drawer dim page; Notes placeholder "Write" on phone
- #1055 several invited by email all show "Invited".
