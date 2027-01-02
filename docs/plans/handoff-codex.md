# What is left: handover for the next developer (Codex or Claude)

> **Start here (26 December 2026):** the founder's own list from trying the test site, [test-site-feedback.md](test-site-feedback.md), comes before everything else on this page.

Written 26 December 2026, updated after each merge. Check GitHub first: a merged PR wins over a line here.
The founder reads on a phone: short, plain answers, only merges, screenshots, blockers and decisions.

## 0. Start here: state on 1 January 2027 and open bugs

**The founder ended the pause on 1 January 2027, evening:** 4 builders (B1, B2, B4 build, B5 fixes bugs) and 2 reviewers (R1, R2) work through this whole file. A change that is not a screen is merged once its review and the checks are good. A change people see waits for the founder, with pictures. What is merged, reviewed or waiting, with every commit: [`progress-ledger.md`](progress-ledger.md). That file wins over the older lists below. `main` is `b0f32961` (#1288).

### Where things are (read from GitHub on 1 January, evening)

After the pause other builders (Helium and Sonnet, started by the founder) worked on this list. Nothing was merged or deployed: `main` and the test site are still `b0f32961`. None of the new commits has an independent review yet.

| PR | Head | What | Checks | Left |
|---|---|---|---|---|
| #1293 | `ca24e96c` | Fourth joint check: #1284, #1281, #1290, #1270, #1296, #1295 | all green; Neon check green on `b546fe4f` | look at its last commit (one test file), merge, then migration `0438` on the test database before its deploy |
| #1303 | `cb0b851e` | bugs 1, 2, 3, 7 below (empty map, form editor row, rounded bar, search icon) | all green | R2 with pictures; the same button order in the other phone editors is not done |
| #1302 | `2c6b2e4b` | phone top row; now also initials in the theme color and one title size | red: browser 9/16, `wave4-viewports-animations.spec.ts:256`, the offline page did not appear | find the cause; R2, R3; new pictures for the founder |
| #1298 | `95c893f3` | task board follow-up, and bug 14 | all green | R1 reads the new commit |
| #1304 | `9ae03917` | bugs 10 to 13 (double requests) | red: browser 9/16, `social-inbox-screens.spec.ts:375`, unread dots stay after "mark all read"; the change does not touch that screen | find the cause; two reviews (booking mail) |
| #1305 | `d8eb8dac` | project totals in the ministry's currency, `0441` | red: its own new test, `cw-budget.test.ts:388`, expects 404 and gets 403 | fix, two reviews, Neon check; only after `0438`, `0439`, `0440`, with a new journal entry |

Not started: bugs 4, 5, 6, 8, 9, 15; the corrections of #1287 and #1294; the reviews of #1292, #1297, #1299, #1300, #1301; the brand color buttons; `0440` and `0442`.

### Bugs the founder found on a phone (first when work starts again)

1. **Directory shows no map.** Personal app, Directory (`/account/churches`), when no church is listed yet.
   Cause: `src/components/churches/churches-screen.tsx:145`, `const map = initial.length > 0 && streetsConfigured && …`.
   Wanted: the map always shows; "No churches listed yet" stands small on the map. Keep the list and "Add my church" reachable. Phone and computer, light and dark.
2. **Form editor on a phone: too many buttons in the top row.** `src/components/crm/forms/form-editor.tsx:209-210` and the row around it.
   Wanted: Back, "Saved", Publish, then the three-dot menu on the far right, with clear space between Publish and the menu. Undo and Redo leave the row and go into that menu, as in the newsletter editor (`campaign-editor.tsx:427-428`), so nothing is lost. Same order in the other editors on phones.
3. **Same screen: the Build / Settings / Preview bar has square corners over the rounded panel** when scrolled (`form-editor.tsx:233`, the sticky bar). Seen in the founder's picture.

The founder checked the rest of the list on the test site and said the other fixes are correct. The third round (`b0f32961`) is on the test site since 1 January, 02:45 UTC; the founder has not tried it yet.

### The founder's points on the new phone top row (1 January, #1302, before its merge)

- **No profile picture: the circle with initials is brown; it must take the theme's main color** (blue in today's theme), and follow when the theme changes. The founder calls the brown horrible.
  Source: `--hv-avatar-grad` in `src/lib/theme-registry.ts` (light `#8a5f50` to `#5c4650`, dark `#a57666` to `#503f48`), used in `phone-nav/phone-header.tsx:49`, `settings/screens/members-screens.tsx:61` and other places (search for the name). Use the theme's `--primary` with its own text color, light and dark, letters readable (4.5:1). Change the shared value, not each screen.
  Also brown: `--hv-avatar-1`, one of the four colors other people get in lists. Replace that brown too; the other three may stay so that people can be told apart.
- **Title size:** "People" and "Directory" are larger than the title on Home and on the personal Home. Make all titles in this row the same size.
- **Bottom bar at 360 px:** the blue mark sits beside its icon, and on Directory in dark a square patch shows. Find out first whether it is real or only the moment of the picture.
- **Long ministry names** end in "…" on Home. That stays: the full name does not fit between the picture and the bell.
- The founder has the pictures; the look is not yet confirmed in words.

### Bugs found by the reviewers on 1 January (main `705b4069`), not started

4. Community post page: two back arrows, one in the community header and one beside "Discussion". Keep one.
5. Event editor: the header with Back scrolls away with the page; the page ends 81 px above its bar.
6. New reading plan: 52 px empty under the Save/Send buttons at the end of the page, should be 12.
7. Form editor, "Add question" sheet at 360 px: the search icon sits outside its field.
8. Profile page for a person without a name: the red warning shows before anything is typed; the page scrolls 60 px too far at 360 px.
9. Organizations opened by a direct link while that tool is switched off: the old table, without the bottom bar.
10. Booking: the same request arriving twice at once can make the emailed code stop working (`holdBooking`, `src/server/booking/public.ts`).
11. Two admins inviting the same address at once: one gets a server error; one invitation exists, as it should (`inviteMember`, `src/server/access.ts`).
12. Double tap on a free course or download: one of the two answers "not found"; the enrolment is right.
13. Two ministries with the same name opening link in bio for the first time at once: one gets "address already taken" (`getBioPage`, `src/server/link-in-bio.ts`).
14. Task board: clearing the due date of a repeating task gives a server error (`campaign-boards.ts:210`, rule `crm_task_repeat`).
15. `glisse-switch.spec.ts:79` is unstable on the development server; once a switch in a disabled group changed its state. Find out whether that is the app or the test.

Already fixed and waiting for a review or the next joint check, so do not build again: fundraiser "unsaved changes" (#1300), slow typing in long lessons (#1299), download limit (#1301), task board follow-ups (#1298), messages at the bottom (#1247), chosen public name (#1292), old broken uploads (#1297), iPhone profile photo (#1284).

### The founder's choices for the headers (31 December and 1 January)

**Top row on phones (approved 31 December, built: #1302, `7d2f4cc7`, not reviewed, full check not run; the founder has the pictures). Open points: see the founder's points above:**

- Profile picture on the left, the title or its dropdown in the middle, the bell on the right.
- **Nothing around the picture or the bell**: no circle, no box, no shared pill.
- On all phone screens of the ministry app and of the personal app. The ministry's own list of Communities gets it too.
- Home: without the small square with initials.
- Inside a community everything stays as it is now.
- Editors and the Bible reader keep their own tools.
- The founder sees pictures (360 and 390 px, light and dark) before it is merged.

**List header on phones (approved and on the test site):** People, Organizations and Forms: Search, then the filter icon, then Plus. The same order on every list.

**List header on computers (approved 1 January, #1287):** People, Organizations, Forms and Audience in one row, with three small fixes before the merge: one Filters icon, the short word "Search" (the long name stays for screen readers), one look for the search box. Then the same header for Projects, Communities and the other newsletter lists, with pictures first.

**Editors on phones (1 January):** Back, "Saved", Publish, then the three-dot menu on the far right, with space between them. Undo and Redo are in the menu, not in the row (bug 2 above).

**Also decided:** one back or close button per screen; main buttons in the brand color, not black, delete buttons stay red; the map in the Directory always shows; the current map file (3.8 GB) is good enough, the 70 GB one is not approved.

### Ministry Home redesign — Minimal metrics (founder approved)

The founder selected **Minimal metrics**, not the unified 2×2 overview card or the action-list variant, after comparing three interactive Home mockups. This is a refinement of the existing PB2 Home/navigation work (point 56), not a new numbered task or a redesign of the already-approved phone header. The orchestrator must reconcile with current main and active PRs before assigning; #1384 already owns the drawer/soft-tinted Home-favorites treatment and #1375 owns drawer Edit, so do not repeat or overlap their work.

- **Top overview:** replace the four individual quick-count cards (including the first-card hero gradient) with one flat, compact horizontal row of four equally spaced, individually tappable metrics: Tasks, Follow-ups, Messages, Events. No enclosing card, colored tile backgrounds, gradients or individual shadows; small neutral line icons, prominent tabular counts, readable short labels and secondary context (overdue, to do, unread, upcoming) with very subtle vertical dividers. Reserve semantic colour for actual attention states (e.g. overdue tasks in a contrast-safe red). Keep the live counts and destinations, permission/entitlement filtering, and meaningful zero states; don't invent metrics. Fewer authorized metrics redistribute evenly. Fit at 320/360/390px without horizontal scrolling, clipping or overlapping labels; accommodate long translations and text scaling using a sensible responsive wrap if needed.
- **Rest of Home:** retain the existing personalized/collapsible sections and functionality. Keep Favorites as compact soft-tinted icon shortcuts consistent with the approved drawer (coordinate with #1384); use quiet section headings and compact grouped rows, clear chronological schedule times, interactive My work checklist, and Active projects with clean thin progress where an actual value exists. Keep meaningful analytics below the daily overview, recent/pinned compact, empty sections natural-height and honest, in line with previously merged point 56 work. Preserve individual section order, hide/show, favorites, reset, task completion, deep links, permissions, first-steps/onboarding, and all existing data. Don't force new default preferences on existing users.
- **Implementation boundary:** the earlier code audit identified `src/components/home/ministry-home-body.tsx` calling `PhoneQuickCards` with `hero`, and `src/components/phone-nav/phone-quick-cards.tsx` also used by Tasks. Re-check actual HEAD; create/reuse a Home-only variant or component so the Tasks screen and other callers do not accidentally change. Keep the approved phone top row (picture/title/bell), existing dock and separate +, and responsive desktop/tablet Home. Match the same restrained metrics treatment on ministry Home across screen sizes; do not replace the personal Home verse or add four ministry metrics there. No new backend, migration, dependencies, new analytics, or duplicate PR.
- **Acceptance:** screenshot before/after on 320/360/390px and tablet/desktop, light/dark, installed PWA safe areas and large text. Test counts, correct links, unauthorized metrics omitted, all zero and unread/overdue cases, preserved customization, keyboard/focus/touch targets and Tasks regression; keep existing performance and accessibility requirements. Reviewer checks exact head and green CI, founder approves screenshots before merging any visual change. Existing staging and production restrictions remain in force.

## 1. Where things stand

- **The rebuilt app is in `main`** since 26 December 2026 (#1159), packages 1 to 17. `ui-rework` is finished: start new work from `main`.
- The lists are in this folder: `end-list.md`, `lost-words.md`, `done-twice.md`, `while-working.md`, `arriving-new.md`, `lots-of-data.md`. Drawings: `docs/design/reference/`.

## 2. The test site (approved by the founder, made-up data only)

1. Done: every CI job and the Neon migration check green, merged into `main`.
2. Still to run once: the four browser specs that skip without `TEST_DATABASE_URL`.
3. Test site database, before the app is deployed. The tool is `npx tsx scripts/staging-migrate.ts`:
   - make a restore branch of the staging database first;
   - look: 248 migrations recorded, the last `when` is 1797679399379, otherwise stop;
   - run with `--rehearse` (rolls back), then apply (one transaction);
   - check the number of migrations, table owners, forced row security.
4. Set the secret `HARVEST_STAFF_CHECK_KEY_V1` (32 random bytes, hex) and confirm the keys in `docs/setup/production-migrations.md`. Sign-in protection values are private: ask the founder, never write them in this repository.
5. Deploy: workflow `cf-staging.yml`, by hand, from `main`, `action=deploy`. Prefer fixing forward over rolling back.
6. New address `staging.theharvest.io` (step 8 in `docs/plans/new-domain.md`). The old staging address keeps working. No website copy.
7. The founder signs in once, then `scripts/platform-staff.ts grant <userId> owner --by <name>`. The founder sets up the second check and saves the recovery codes. Ministries of a Harvest Owner have no plan limits.
8. Smoke test with an older account: Home, People, a gift, a project, a community, Files, Volunteers.
9. Measurements: `docs/performance/2026-12-26-before-main.md`; many people at once with `tests/perf/staging-load.ts` (its header says what it needs; remove the test token afterwards); the Safari run by hand.
10. One page for the founder: what was tested, numbers against targets, what was fixed, what stays.

**The live app needs a separate yes for every step**: database, deployment, real emails, payments, web address changes.

## 3. First after `main`

1. "Request a correction" row (U10-07), `src/components/settings/settings-more-panels.tsx`.
2. Founder's wish: the Harvest wheat icon next to "Made with Harvest" on every public page and state, light and dark, as one shared component. Today the line is in `forms/visitor-frame.tsx`, `link-in-bio/bio-view.tsx` and `public-ministry/give-flow.tsx`.
3. Quick "New project" sheet stores no currency and reads as USD: fix before a ministry using euros joins.
4. Finished drafts, waiting for review; their base is now `main` (give migrations new numbers after the last one):
   - #1117 phone bar pins, #1120 nothing is sent twice (needed before real email), #1123 clean-up schedule (stays off until the founder says yes)
   - #1125 Harvest team: Home, Ministries, Team, History; then the approved Pause screens
   - #1152 accessibility
   - branches without a PR: `claude/u03-last`, `claude/endlist-settings`
5. Less JavaScript on the first open: 764 kB in 61 files; load the charts on Home later. Measure before and after.
6. Then the first item after the beta: level gifts (`docs/design/reference/level-gifts`, drawings approved).

## 4. Small list

`end-list.md` has the older points. Found since then:

**Words and looks**
- Received referral: old rows, square buttons, UTC times. Challenge on the phone: header without a title. Author page: "Digital product" and "Product" for the same thing.
- A project's QR code list and the newsletter embed still have the old look. Organizations on the phone is a table, should be a list.
- Empty pages with a small icon instead of the drawing: Imports, Import status, Pipelines, Custom fields, Activity, Project drafts; on the computer also Responses, Follow-up, Privacy requests, Task lists, QR codes.
- Rights page: plainer words, one title. Newsletter confirmation: "If this link is still valid" reads unsure (the server answers the same on purpose).
- "You are the team member of Volunteers" should be "You are on the Volunteers team". A member's "Calendar" entry that opens Bookings should be called Bookings.
- Sign-in invite screen, for everyone: "No code? Write to hello@theharvest.io."
- Dark theme: newsletter step circles too bright; "Answer them" field bluer; chosen filter in the staff list too pale.
- Newsletter: "Picture beside text" leaves white strips next to long text; long weekday touches the date tile.
- Trip album: gap above the caption on the phone; "Add photos" far below the photos on the computer.
- Home: "and €10" sits under $210; very large amounts are cut on Finance and Fundraising on the phone.

**Behaviour**
- Text typed before a slow page is ready disappears: new event title, QR search, chat box.
- After joining a draft project, Home does not show it. Opening the invitation again should say "already joined" and open the project.
- Back after accepting an invitation shows "Tell us who you are". Signed-out product page has no Save.
- Clicking another report in the Harvest team's Help drops a half-written answer on the computer (`staff-help.tsx`).
- "Going" pressed again removes a check-in pass. Repeating a door check-in or an invitation says it failed although it worked.
- A document renamed by two people: the last one wins. Newsletter and giving page have no Reload after a clash.
- Bank import: two identical real lines count as one. Importing the same CSV again doubles people who only have a name.
- Initials can cut an emoji in half (`src/lib/initials.ts`). Member picker in chat also matches a hidden id (`chat-composer.tsx`).
- Event cards on a link page do not name the time zone. "Available until" on a minister profile and some social screens use the wrong zone.
- Accessibility: header titles at 200% text, missing or double page headings, the team's check screen scrolls sideways at 200%.
- A public page shown inside a frame on our own site counts as a visit.
- Report pictures are made as WebP only: accept JPEG and PNG too, for iPhone.

**Speed**
- Per-row permission checks remain on `giving_recurrences`, `ministry_expenses`, `giving_receipt_*` and `giving_statement_*`. #1143 shows the pattern.
- Inbox (6 s) and Newsletter (5.7 s) miss the 2.5 s target on a slow phone with a lot of data. Measure first, fix, measure again.

## 5. Before real people (Point 53 beta readiness)

Updated 28 December 2026 after Waves 1–5 merged to `main` (`#1182` editor/link-in-bio/community preview/newsletter blocks, `#1183` stale lists/calendar speed/phone header & Help/logo, `#1187` plain buttons/Forum icon/valid image uploads/Discover status, `#1188` route skeleton/scroll memory/sheet overlays, `#1190` nav/chrome/Writing editor/personal directory/launch cleanup). **Wave 6** (remaining UI/copy polish) is in flight. **Wave 7B audit** found 3 remaining code bugs to fix in focused PRs before beta sign-off:
- Point 50: `public.event_public_rsvp` (`drizzle/0251_event_public_pages.sql:204-208`) bumps `version` on repeat `"going"` (invalidating valid QR passes); `public.event_checkin_perform` `going` (`drizzle/0385_event_guest_list.sql:45-49`) returns `not_found` on retry when already `"going"`.
- Point 51: `paymentFingerprint` (`src/server/giving-statement-csv.ts:24-29`) collapses two genuinely identical lines within one bank statement into a single fingerprint.

### Ready vs gated (beta enablement)

| Area | Status | Notes |
| --- | --- | --- |
| Core app (Home, People, Projects, Events, Communities, Services, Volunteers, Writing, Help) | **Ready on test site** | Synthetic data only; Waves 1–5 merged (`#1182`, `#1183`, `#1187`, `#1188`, `#1190`). |
| QR connect, RSVP & door check-in | **Ready with 2 fixes** | Offline queue, tap & QR scan work; repeat `"going"` pass/retry fixes above still needed. |
| Manual giving, expenses, recurring schedules & pledges | **Ready with 1 fix** | Idempotency keys wired for pledges/recurrences/refunds; bank-import identical-line fix above and Unicode PDF receipts (Point 52) still needed. |
| Real email, SMS & automated messages | **Gated** | Needs `#1120` (no double send), STOP-reply storage, and booking-mail bounce isolation. |
| Free public files & "Look inside" | **Gated** | Hidden until a real virus scanner for uploads is approved and enabled. |
| Live payments / collection & real social providers | **Gated** | No live provider enabled; needs separate founder approval and credential-wipe fix. |
| Plan enforcement (`HARVEST_PLAN_ENFORCEMENT=enforced`) | **Gated** | Founder decision pending on initial plan for first 5–10 ministries. |
| Closed-ministry erasure & clean-up schedule (`#1123`) | **Gated** | Stays **off** until explicit founder approval. |
| Legal pages, privacy text & company details | **Gated** | Needs corrected privacy text, company name/address, and lawyer review. |
| Post-beta modules (connected drives, task board, quizzes, AI, visual automation, website builder, own domains) | **After beta** | Stays out of beta scope. |

### Beta owner onboarding checklist

Run on the test site with **two accounts** (a new ministry owner + a separate personal account), **phone first**, then desktop, light and dark:
1. **Sign up & onboarding:** Create the new ministry owner, complete onboarding (time zone & currency set), and confirm Home loads cleanly.
2. **Project & event:** Create one ministry project and one event (check title, time zone, currency, and visibility).
3. **QR response & consent-aware follow-up:** Open the public event/connect page from the personal account, submit a QR/connect response with explicit consent choice, and confirm follow-up respects consent.
4. **Volunteer & donor flows (where enabled):** Create a team and shift, assign/confirm as the personal account, verify in-app notice; record a synthetic manual gift/pledge and verify currency-separated totals.
5. **Community / beginner course (optional):** Join a community or free beginner course from the personal account and verify access.
6. **Help & reporting:** Submit a Help report with a screenshot (phone and desktop) and confirm it appears cleanly in staff Help without losing drafts.
7. **Gated-flow check:** Confirm gated items (live payments, real emails/SMS, public file uploads, ministry erasure) remain off and clearly unavailable.

### Remaining operational checks before real people

- Clean-up jobs running, corrected privacy text, company name and address, a lawyer's look at the legal pages.
- A real virus check for uploads (costs money, ask first). Free public files and "Look inside" stay hidden until then.
- Plan limits on (`HARVEST_PLAN_ENFORCEMENT=enforced` in the deployment settings). Open question for the founder: which plan do the first 5 to 10 ministries get?
- Cost warnings at the hosting, database and email companies. Dependency alerts on.
- Phone test by the founder: Galaxy S22 Ultra, an older Android, an iPhone (Bible reader: the bars hide while scrolling).
- **Intellectual property / anti-cloning (founder, 31 December 2026):** the existing [§B/C launch checklist](test-site-feedback.md#28-december-reconciliation--single-remaining-launch-checklist) owns this; the detailed acceptance is [infrastructure PRD §11.3](../prd/cloudflare-infrastructure-migration.md#113-intellectual-property-and-anti-cloning-launch-acceptance--founder-approved-31-december-2026). Verify server authority and entitlements, secrets/prompts, production browser artifacts and source maps, debug/comment cleanup, staff and unreleased code boundaries, internal API docs, route authorization, rate and response bounds; reuse existing security/build/plan owners and tests. Existing legal/brand owners handle anti-copy/scraping Terms, copyright/provenance and trademark assessment. Keep the repository public until launch cutover; no paid CI/tools or weaker tests. Make it private before public marketing/launch with founder approval; then run an independent site-only reconstruction review in an approved synthetic environment before unrestricted release. Keep findings private and fix material exposures; no new feature or activation implied.
- Before the repository becomes private: the build needs up to 8.2 GB of memory, private runners have 8 GB.
- Before real email: `#1120`, and booking mails must not be blocked by one address that always fails.
- Before automatic messages: a STOP reply must be stored. Before a real social provider: a credential can be wiped between claim and call.
- Erasing a closed ministry stays **off** until the founder gives a separate yes.

## 6. Rules that stay

- Read `CLAUDE.md`. The writer never reviews their own work. No force pushes. Never skip a test. Synthetic data only.
- Build only from approved drawings, the paid kit or existing Harvest components; show the founder any new screen first. No new palettes, libraries or product expansion before launch.
- Never write security weak points, protection limits, personal addresses or secrets in this public repository.
- Migrations: never renumber merged ones; numbers and `when` values rise after the last one in `main` (0425 on 26 December); test an upgrade from the previous head.
- Phone screens behave like an app: 44 px targets, drawers, Back closes the top layer. Files open inside Harvest and are saved offline there, never handed out as a download.
- After the beta, already decided: Storage with connected drives, the task board, quizzes, ads, everything with AI, the visual automation builder, the website builder and own web addresses.
