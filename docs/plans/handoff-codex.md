# What is left: handover for the next developer (Codex or Claude)

Written 26 December 2026, updated after each merge. Check GitHub first: a merged PR wins over a line here.
The founder reads on a phone: short, plain answers, only merges, screenshots, blockers and decisions.

## 1. Where things stand

- The whole rebuilt app lives on `ui-rework`; packages 1 to 15 are merged. `main` still has the old app plus 4 small docs commits that merge cleanly.
- **Package 17, PR #1154** (branch `claude/package-17`) is the last one before `main`. It contains package 16 (#1127), so only #1154 is merged and #1127 is closed with it.
- Still to join in #1154 on 26 December: #1142, #1148 and #1157 (approved); #1149, #1151, #1128 with #1150, #1153 and #1156 (screens approved, code review open); test fixes for `discover-phone`, `hc14-rights-upgrade`, `lost-words` A4, `office-mail-screen:254`, `published-page` and the ministry switcher focus in `kit-pr2-shell`.
- Lists and drawings are in docs-only PRs: #1052 (`end-list.md`, `lost-words.md`, `done-twice.md`, `while-working.md`, `arriving-new.md`, `lots-of-data.md`), #1102 (booking), #1112 (level gifts). Merge them early: this page points at them.

## 2. To `main` and the test site (approved by the founder, made-up data only)

1. #1154: every CI job green, the Neon migration check green on the exact head, code and screens reviewed by someone who did not write it. Merge into `ui-rework`.
2. Merge `main`'s 4 commits into `ui-rework`, full CI on that frozen head, then merge into `main`. Run the browser specs that skip without `TEST_DATABASE_URL` too.
3. Test site database, before the app is deployed. The tool is `npx tsx scripts/staging-migrate.ts` (from #1137):
   - make a restore branch of the staging database first;
   - look: 248 migrations recorded, the last `when` is 1797679399379, otherwise stop;
   - run with `--rehearse` (rolls back), then apply (one transaction);
   - check the number of migrations, table owners, forced row security.
4. Set the secret `HARVEST_STAFF_CHECK_KEY_V1` (32 random bytes, hex) and confirm the keys in `docs/setup/production-migrations.md`. Sign-in protection values are private: ask the founder, never write them in this repository.
5. Deploy: workflow `cf-staging.yml`, by hand, from `main`, `action=deploy`. Prefer fixing forward over rolling back.
6. New address `staging.theharvest.io` (step 8 in `docs/plans/new-domain.md`). The old staging address keeps working. No website copy.
7. The founder signs in once, then `scripts/platform-staff.ts grant <userId> owner --by <name>`. The founder sets up the second check and saves the recovery codes. Ministries of a Harvest Owner have no plan limits.
8. Smoke test with an older account: Home, People, a gift, a project, a community, Files, Volunteers.
9. Measurements: `docs/performance/2026-12-26-before-main.md`; many people at once with `tests/perf/staging-load.ts` (its header says what it needs; remove the test token afterwards); the Safari run by hand from #1128.
10. One page for the founder: what was tested, numbers against targets, what was fixed, what stays.

**The live app needs a separate yes for every step**: database, deployment, real emails, payments, web address changes.

## 3. First after `main`

1. "Request a correction" row (U10-07), `src/components/settings/settings-more-panels.tsx`.
2. Founder's wish: the Harvest wheat icon next to "Made with Harvest" on every public page and state, light and dark, as one shared component. Today the line is in `forms/visitor-frame.tsx`, `link-in-bio/bio-view.tsx` and `public-ministry/give-flow.tsx`.
3. Quick "New project" sheet stores no currency and reads as USD: fix before a ministry using euros joins.
4. Finished drafts, waiting for review and a new base (give migrations new numbers after the last one):
   - #1117 phone bar pins, #1120 nothing is sent twice (needed before real email), #1123 clean-up schedule (stays off until the founder says yes)
   - #1125 Harvest team: Home, Ministries, Team, History; then the approved Pause screens
   - #1152 accessibility
   - branches without a PR: `claude/u03-last`, `claude/endlist-settings`
5. Less JavaScript on the first open: 764 kB in 61 files; load the charts on Home later. Measure before and after.
6. Then the first item after the beta: level gifts (#1112, drawings approved).

## 4. Small list

`end-list.md` in #1052 has the older points. Found since then:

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

## 5. Before real people

- Clean-up jobs running, corrected privacy text, company name and address, a lawyer's look at the legal pages.
- A real virus check for uploads (costs money, ask first). Free public files and "Look inside" stay hidden until then.
- Plan limits on (`HARVEST_PLAN_ENFORCEMENT=enforced` in the deployment settings). Open question for the founder: which plan do the first 5 to 10 ministries get?
- One list "what is on in the beta" for the founder to approve.
- Cost warnings at the hosting, database and email companies. Dependency alerts on.
- Phone test by the founder: Galaxy S22 Ultra, an older Android, an iPhone (Bible reader: the bars hide while scrolling).
- Before the repository becomes private: the build needs up to 8.2 GB of memory, private runners have 8 GB.
- Before real email: #1120, and booking mails must not be blocked by one address that always fails.
- Before automatic messages: a STOP reply must be stored. Before a real social provider: a credential can be wiped between claim and call.
- Erasing a closed ministry stays **off** until the founder gives a separate yes.

## 6. Rules that stay

- Read `CLAUDE.md`. The writer never reviews their own work. No force pushes. Never skip a test. Synthetic data only.
- Build only from approved drawings, the paid kit or existing Harvest components; show the founder any new screen first. No new palettes, libraries or product expansion before launch.
- Never write security weak points, protection limits, personal addresses or secrets in this public repository.
- Migrations: never renumber merged ones; numbers and `when` values rise after the last one in `ui-rework` or `main`; test an upgrade from the previous head.
- Phone screens behave like an app: 44 px targets, drawers, Back closes the top layer. Files open inside Harvest and are saved offline there, never handed out as a download.
- After the beta, already decided: Storage with connected drives, the task board, quizzes, ads, everything with AI, the visual automation builder, the website builder and own web addresses.
