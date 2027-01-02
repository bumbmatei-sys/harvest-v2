# Progress ledger

The working memory of the build. If a conversation is lost, start here, then check live GitHub: a line here is a record, not proof. The orchestrator (O) keeps it. Last update: **2 January 2027, 09:55 UTC**.

## Read in this order
1. `CLAUDE.md`, `CONSTITUTION.md`.
2. This file.
3. [Master handoff](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8233638670) and [waves PB0–PB5](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8234108803), then the later comments of #1165. The newest founder decision wins.
4. [The founder's numbered list and launch checklist](test-site-feedback.md) (on the branch of #1165), and [infrastructure PRD §§11.1–11.3](../prd/cloudflare-infrastructure-migration.md).

## State
| Item | Value |
|---|---|
| `main` | `4b668c1b` (#1378, Directory listing screen for ministries that are not churches, founder approved 2 Jan). Since 06:45: the joined screens #1328 (`6807066d`, founder approved), #1380 (Inbox test), #1377 (`0447`, `a045a19d`) |
| Test site | serves `6807066d`. Do not deploy a newer `main` before `0447` (and `0448` if merged) is applied there, after a new restore point and a rehearsal |
| Night work | The founder ended the pause on 1 Jan, evening: B1, B2, B4 build, B5 fixes bugs, R1 and R2 review. Not a screen: merged with MERGE-OK on the exact head and green checks. Anything people see waits for the founder, with pictures |
| Waits for the founder (screens) | **Approved 2 Jan, merge when reviewed and green:** #1383 (form views bar, Made with Harvest, Reports; R3 OK on `ede40df9`, full run 53276655258 restarted, because only the short set had finished) and #1384 (drawer, full width, soft tints; sent back at `28b34bc2` for sharpness, Home favorites, Forms and Events icons, focus rings). **Reviewed, pictures to show:** #1376 (names, R2 OK `7592fa1c`), #1364 (Harvest was updated, R1 OK `a1484c3d`). **In review:** #1369 (main buttons), #1372 (helper menus), #1387 (Helium, search finds communities and posts), #1389 and #1390 (newsletter blocks; held until the broken block previews are fixed), #1392 (ministry clock in automatic steps), #1393 (link in bio tabs), #1394 (event editor, Back stays). **Not ready:** #1391 (Helium, form cover and logo: must become `0454`, pictures missing), #1375 (drawer Edit, after #1384) |
| Joint check, no screen | none running. Single: #1381 (Events and Forum, R2 OK `10267425`), #1361 (Inbox list, `d707bdf0`, R2 to confirm the new head), #1385 (Overview, R2), #1374 (`0448`, R1 OK `02b089b8`, R2 open), #1370 (`0449`, R1 and R2), #1382 (`0453`, R1) |
| Fresh runs | A rerun of a run started before a migration was merged fails on the journal check: start a new run instead |
| Test site database | at `0446` (415 records, restore point `cf-staging-pre-0444-0446-20270102`). 8 of 10 database branches in use. An old restore point goes only with the founder's yes |
| Next free migration | `0455`. Order: `0448` #1374, `0449` #1370, then by readiness `0450` B1 order of the drawer (#1375), `0451` B4 project notice, `0452` B5 paused communities part two, `0453` #1382, `0454` Helium form cover and logo (#1391). Later, number when ready: currency (#1305), B5 file clean-up. O gives out numbers, ask right before finishing |
| Current wave | PB1 nearly done; PB2 under way: drawer, Public hub, personal Directory, link in bio. Builder B6 (since 2 Jan): ministry time zone in automatic messages, saves whose answer was lost, articles and lessons like the newsletter. **Helium** builds U03-08, U03-10 (list only) and U03-11: nobody else touches these |
| Private beta | **Not ready.** Green checks do not change that; the physical-device findings of 30 Dec must pass on a device first |

## Never without a separate founder yes
Production deployment or migration, DNS, spending, live providers or payments, real email or messages, switching cleanup or erasure on, making the repository private, Vercel of any kind. The repository stays public until launch cutover. Declined, do not reopen: the glass redesign of the bottom bar (point 6). Parked: point 35. No new scope.

## Rules for every task
- One owner per file. The table "File ownership" decides; need a file outside your lane, ask O before editing.
- Own worktree and branch (`claude/pb<wave>-<topic>`) from current `main`; small pull requests; draft first. Never push to another owner's branch.
- Reproduce on current `main` first. If it is already fixed, write the evidence and close the task; do not rebuild.
- Root cause, not a patch over it. A test must fail before the fix and pass after. Never skip, disable or loosen a test or a guard.
- The writer never reviews. Migrations, security and shared contracts need two reviews. A review names the exact commit; a new commit needs a new look.
- Only existing approved kit and Harvest components, tokens from the theme registry, phone first (360/390/430 px, light and dark), 44 px touch targets, "ministry" not "workspace" on screen, no vendor names, American spelling.
- Screens the founder must see before merge: the ministry and personal drawer, the link in bio builder, the giving person field (#1230).
- Synthetic data only. The repository is public: no personal data, secrets, protection limits or security findings in code, commits, pull requests or comments. Findings go to O privately.
- `messages/en.json`: add only keys of your own area; regenerate `src/i18n/client-namespaces.generated.ts` instead of merging it by hand.

## Lanes and file ownership (PB1)
| Lane | Works on | Owns |
|---|---|---|
| B1 shell | shared header, filter, back, overlays, scroll, keyboard, safe area, buttons, toast, list header, bottom white bar; #1117, #1152 | `src/app/globals.css`, `src/components/ui/**`, `src/components/phone-nav/**`, `src/components/app-shell/**`, `src/components/editor/editor-shell.tsx`, motion and scroll helpers |
| B2 media and identity | one upload contract and its consumers, pictures, PDF, avatars | `src/lib/media-upload.ts`, `src/lib/public-picture.ts`, `src/lib/files.ts`, `src/lib/event-cover.ts`, image slots and pickers, upload routes |
| B3 content | one block schema and one save/publish lifecycle for newsletter, articles, lessons, forms | `src/components/newsletter/**` (its image picker is lent to B2), `src/lib/email/**`, `src/lib/article-blocks.ts`, writing, forms builder |
| B4 domain | person picker, giving, services, volunteers, events, safe retries; left-overs of #1120 | `src/components/crm/person-field.tsx`, giving, fundraising, finance, services, events, projects and their server files |
| B5 platform | checks, test-site infrastructure, map file for the test site, API limits, build hygiene; #1125, #1123, #1209, #1215, #1223 | `.github/**`, `cloudflare/**`, `scripts/**`, `src/worker/**`, `public/_headers`, runbooks |
| O | sequence, migration numbers, merges, test-site updates, this file, shared test fixtures, lock files | `drizzle/**`, `package.json`, `docs/plans/**` |

Reviewers: R1 architecture, data, security (first for B2, B5 and anything sensitive). R2 screens and accessibility (first for B1, B3). R3 behavior, speed, tests (first for B3, B4).

## Tasks
Test site: "no" = merged or open but not deployed there yet. Device = checked on a real phone.

| Wave | Task | Owner | PR | Commit | Checks | Independent review | Test site | Device | Blocker |
|---|---|---|---|---|---|---|---|---|---|
| PB1 | New profile picture shows at once in the header | B2 | #1225, merged `8ee59a1c` | `695884b1` | green | R3: OK | no | no | author picture in the course builder can stay old for an hour: B2, next |
| PB1 | Files with a fixed name are kept by the browser | B5 | #1226, merged through #1271 `6bc8d395` | `9efe5b4a` | green (6 required), 2 browser reds explained in #1271 | R1: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | One upload helper; photos up to 40 MB, never refused for pixels at 10 MB or less | B2 | #1227, merged `bb7ebcbb` | `ef49e159` | green | R1: OK, R3: OK | no | no | a very large photo on a real phone |
| PB1 | Article pictures in feed and blogs | B3 | #1228, merged `d009a1c9` | `d40f3ee2` | green | R3: OK | no | no | – |
| PB1 | Newsletter signature and team pictures, "Fix" links, goal bar | B3 | #1229, merged `bce12285` | `486de764` | green | R2: OK | no | no | – |
| PB1 | One person field in giving | B4 | #1230, merged `7d3f5956` | `3fce52c8` | green | R1: OK, R2: OK; founder approved the look 31 Dec | no | no | – |
| PB1 | Tests: automatic-message race and ministry isolation no longer fail by chance | O | #1231, merged `a8eb35c8` | `58f5f152` | green | R1: OK | tests only | – | "revoked admin" test in the same file has the same race: B5 takes it along |
| PB1 | Speed baseline (measurements only) | B5 | #1232 | `ef37ea4f` | stopped by O to free places | read by O | documents | – | run again when the fixes are through |
| PB1 | Both text boxes of one part keep the same words; saving leaves the cursor | B3 | #1233, merged `bbca452b` | `7fcef000` | green | R3: OK; also tested together with #1229 | no | no | typing with a real phone keyboard |
| PB1 | No extra space under a Save bar in sheets and at the end of full screens | B1 | #1234, merged `9cdfcc06` | `e52b858a` | green | R2: OK | no | no | – |
| PB1 | **The founder's white space** (Fundraising, Forms, reading plan editor) | B1 | #1252 | `2f94046a` | see #1252 | R2: OK | no | no | the founder on the installed app |
| PB1 | Full screens end at their content; tablet Save bar; form Preview paints Submit once | B1 | #1267, merged through #1271 `6bc8d395` | `fdaf3bab` | green (6 required), 2 browser reds explained in #1271 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Shared picker: no early Create, focus after Clear, search errors with Try again | B4 | #1235, merged `0e8c95bb` | `f91d1f0b` | green | R1: OK, R2: OK | no | no | follow-up: "Already chosen", visible searching, 44 px rows |
| PB1 | Automatic build checks (screens, source rules) | B5 | #1236, merged `37a94b4d` | `0279df74` | green | R1: OK | – | – | small follow-ups |
| PB1 | Browser tests wait for pieces of a page that are still arriving | O | #1237, merged `bcf12e06` | `2f06e83b` | green | R3: OK | – | – | two specs still to move to the helper (B5) |
| PB1 | Restore drill on the current schema | B5 | #1238 | `0014a542` | stopped by O to free places | – | documents | – | read by O; run again when the fixes are through |
| PB1 | Made once after a lost answer: services, orders, teams, shifts, gifts, forum replies | B4 | #1239, merged through #1271 `6bc8d395` | `65aca5cc` | green (6 required), 2 browser reds explained in #1271 | R1: OK (server), R3: OK (screens) | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Saving tells the truth in newsletter, forms, automations | B3 | #1240, merged `1c46d847` | `2108e0f5` | green except browser 4/16 (Ads page measured while reloading, fixed by #1256) | R1: OK, R3: OK | no | no | – |
| PB1 | The editor names the part that stops saving; Fix leads to it | B3 | #1244, merged `fe68ea49` | `db95fe30` | green except browser 5/16 ("Review saved." lost on refresh, fixed by #1256) | R3: OK, R2: OK | no | no | – |
| PB1 | Lessons and sales pages keep every word | B3 | #1246, merged through #1271 `6bc8d395` | `4ce3717e` | green (6 required), 2 browser reds explained in #1271 | R3: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Short message bar at the bottom center | B1 | #1247 | `e3171a40` | held | R2: reading the two corrected points | no | no | B1, then R2 |
| PB1 | Limit on data downloads, switched off | B5 | #1248, merged through #1271 `6bc8d395` | `718c0e49` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Attached files follow the file's own reading rule | B4 | #1249, merged through #1271 `6bc8d395` | `77794da7` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Files screen on the upload helper | B2 | #1250, merged through #1271 `6bc8d395` | `ad373fc8` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | A late upload no longer drops another file | B2 | #1251, merged through #1271 `6bc8d395`, on top of #1250 | `3e32c260` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Account photo: JPEG accepted (iPhone), migration `0438` | B2 | not open | – | – | – | no | no | in work, `0437` is in `main` |
| PB1 | List header: Search, Filters, + (phone; desktop in its own change after it) | B1 | #1243, merged through #1271 `6bc8d395` | `0010bdb4` | green (6 required), 2 browser reds explained in #1271 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Read limits for public pictures and calendar links | B5 | #1242, merged `c37ff6b4` | `9e586f26` | green | R1: OK, R3: OK | no | – | values as Worker secrets, set later |
| PB1 | Course, product and attached files on the upload helper | B2 | #1245, merged `3f333532` | `deb69884` | green except browser 5/16 (#1257 fault) and 14/16 (test looked at a hidden streamed copy; B5 fixes the helper) | R1: OK, R3: OK | no | no | – |
| PB1 | Project totals in the ministry's currency, migration `0441` (reproduced on `main`: spent stays 0) | B4 | – | in work | – | two reviews and the Neon check | – | – | migration `0438` |
| PB1 | Services: attached files follow the file's own reading rule; task routes follow the board limits | B4 | – | after #1235 | – | two reviews for the first | – | – | – |
| PB1 | Remaining uploads on the helper, in this order: course and product files, Files (PDF), galleries, newsletter picker and ministry logo, communities; social uploads that never finish; slow uploads cut at 30 s; account photo without WebP | B2 | – | – | – | – | – | – | #1227 |
| PB1 | White space on long editors (fundraiser, forms, reading plan) | B1 | #1252, merged `2f94046a` | `5fb727cf` | green except browser 16/16 (offline store fault of `main`, fixed by #1257) | R2: OK | no | no | founder confirms on the installed app |
| PB1 | One editor block schema and save/publish lifecycle: stale second editor, one save lifecycle, name the invalid block, lessons and sales page, caret and geometry, new articles open the block editor | B3 | – | in work | – | – | – | – | – |
| PB1 | Services, volunteers and giving: safe retries and read contracts | B4 | – | – | – | – | – | – | – |
| PB1 | Harvest staff screens, port of #1125, migration `0437` | B5 | #1241, merged through #1271 `6bc8d395` | `e671fb86` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Server limits, in small changes: exports, roster, body sizes after measuring | B5 | – | in work | – | two reviews each | – | – | details private |
| PB1 | Street map on the test site | O | #1261, merged through #1271 `6bc8d395` | `af3d77dc` | green (6 required), 2 browser reds explained in #1271 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Test guards: shared helper in every browser test, tighter build check | B5 | #1253, merged `ece23bf6` | `36e8704c` | green except browser 6/16 (#1257 fault) and 16/16 (date helper pages one month too far in the last hour of a month; B5 fixes the helper) | R3: OK | tests only | – | – |
| PB1 | Public pictures for many people on one connection | B5 | #1254, merged `ab30aacc` | `75885492` | green | R1: OK | no | – | – |
| PB1 | A live sales page changes only on "Publish changes" | B3 | #1255, merged through #1288 `b0f32961` | `77fa6127` | all checks green in #1288 | R1, R3: OK | no | no | follow-up: picked pages kept 24 hours, clearer message |
| PB1 | "Review saved." stays readable; the Ads test waits for its numbers | O | #1256, merged `f465fbe7` | `7ccffe48` | green | R1: OK | no | no | – |
| PB1 | Looking for offline files no longer creates an empty store | B5 | #1257, merged `0ff8f8be` | `04628567` | green | R1: OK, R3: OK | no | no | – |
| PB1 | Several gallery pictures at once | B2 | #1258, merged through #1271 `6bc8d395`, on top of #1251 | `63072fa1` | green (6 required), 2 browser reds explained in #1271 | R2: OK, R1: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Limit on the size of one request | B5 | #1259, merged through #1271 `6bc8d395` | `9210eef7` | green (6 required), 2 browser reds explained in #1271 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Volunteer roster reads at most a little over a year | B5 | #1260, merged through #1271 `6bc8d395` | `9373ba72` | green (6 required), 2 browser reds explained in #1271 | R1: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Room for many people behind one address on shared pages | B5 | #1262, merged through #1271 `6bc8d395`, on top of #1254 | `32de3870` | green (6 required), 2 browser reds explained in #1271 | R1: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Picker: "Already chosen", old rows held while searching, 44 px rows | B4 | #1263, merged through #1271 `6bc8d395` | `5e5c52af` | green (6 required), 2 browser reds explained in #1271 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Newsletter pictures and ministry logo accept phone photos | B2 | #1264, merged through #1271 `6bc8d395`, on top of #1258 | `83af7169` | green (6 required), 2 browser reds explained in #1271 | R1: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Journey tests for services, volunteers and the door (points 48–50); a reload asks about typed words | B4 | #1265, merged through #1288 `b0f32961` | `a281acf9` | all checks green in #1288 | R1: OK (R3 on the earlier commit: five points, answered) | no | no | #1288 |
| PB1 | Church directory: room for many people on one connection | B5 | #1266, merged through #1271 `6bc8d395`, contains #1262 | `f28784f4` | green (6 required), 2 browser reds explained in #1271 | R1: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Words kept on the device carry their person | B5 | #1268, merged through #1279 `705b4069` | `b9077979` | all checks green in #1279 | R1: OK, R3: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | List header: large text and dark contrast | B1 | #1269, merged through #1271 `6bc8d395`, on top of #1243 | `787b41fe` | green (6 required), 2 browser reds explained in #1271 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | **Joint check of 19 reviewed changes** (#1264 with #1250, #1251, #1258; #1266 with #1262; #1241, #1239, #1259, #1260, #1261, #1263, #1246, #1248, #1249, #1267, #1226, #1243, #1269) | O | #1271, merged `6bc8d395` | `64213d3b` | 6 required green; browser 6/16 (blog-album: "Saved." covers "Try again", fixed by #1247) and 13/16 (old filter path in old-windows.spec, fixed in #1279) | each part reviewed on its own; O joined them (two import conflicts) | deployed 1 Jan | no | done; was: green, then merge commit, close the parts, close #1125 |
| PB1 | New top row on phones: picture left, title in the middle, bell right, nothing around them; Home without the small square; inside a community unchanged (founder approved 31 Dec) | B1 | – | – | – | R2, R3 when pushed | no | no | build, on top of #1271 |
| PB1 | Uploads follow-up: new address keeps the upload, full list said, Undo puts back only the removed file | B2 | #1272, merged through #1279 `705b4069` | `72dc6780` | all checks green in #1279 | R1: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Follow-up of #1239 and #1263 | B4 | #1270 | `4712ebe4` | held, in #1293 | R1 (server), R3: OK | no | no | fourth round |
| PB1 | List header on the computer (56.2: 52 px, one row): People, Organizations, Forms, Audience | B1 | #1287 | `337c0adc` | held | R2 after three small corrections (one Filters icon, short placeholder, one search look) | no | no | approved by the founder 1 Jan with the three corrections; B1, then R2 |
| PB1 | Test helpers: streamed pages after sign-in, dates in the last hour of a month, own address per browser | B5 | #1273, merged through #1288 `b0f32961` | `0db23b83` | all checks green in #1288 | R3: OK | tests only | – | – |
| PB1 | **Second joint check** (#1275, #1272, #1277, #1278, #1274, #1268, #1280, #1282) | O | #1279, merged `705b4069` | `4f3eb404` | all checks green | parts reviewed on their own; corrected tests and joined imports: R2 OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | The tapped part of a letter stays in place; a new text part gets the cursor | B3 | #1275, merged through #1279 `705b4069` | `7e4485d3` | all checks green in #1279 | R2: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Community posts: photos and attachments on the upload helper | B2 | #1274, on #1272, merged through #1288 `b0f32961` | `e7637681` | all checks green in #1288 | R1, R2: OK | no | no | – |
| PB1 | Task board limits; finishing a task is never refused by the column limit | B4 | #1276, merged through #1288 `b0f32961` | `08ffbc40` | all checks green in #1288 | R1: OK | no | – | follow-up: repeating task finished on the project board, wording, undo |
| PB1 | Slow uploads are not cut off at 30 s | B2 | #1277, merged through #1279 `705b4069` | `535a5b33` | all checks green in #1279 | R1: OK | deployed 1 Jan, not accepted yet | no | – |
| PB1 | Church directory follow-up (details private) | B5 | #1278, merged through #1279 `705b4069` | `2fd30e30` | all checks green in #1279 | R1: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Community files follow-up (details private) | B5 | #1280, merged through #1279 `705b4069` | `be3398cb` | all checks green in #1279 | R1, R3: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | The small map on a church's page and the pin picker never open closer than the map file's detail | B5 | #1286, merged through #1288 `b0f32961` | `ff415e02` | all checks green in #1288 | R2: OK | no | no | #1288 |
| PB1 | Repeating-event tests use the next spring: required check red on every branch since 1 Jan 00:00 | O | #1282, merged through #1279 `705b4069` | `d43010a4` | all checks green in #1279 | R3: OK | deployed 1 Jan, not accepted yet | – | – |
| PB1 | Staff lists: focus after "Show more", nothing skipped after a failure | B5 | #1281 | `a361389c` | held, fourth round | R2: OK | no | no | fourth round |
| PB1 | One community post edited in two windows: the second save is refused with a reason | B2 | #1283, merged through #1288 `b0f32961` | `d728188a` | all checks green in #1288 | R1: OK | no | no | #1288 |
| PB1 | Account photo from an iPhone (JPEG), migration `0438` | B2 | #1284 | `c69a891a` | Neon check green (run 53069969207), fourth round | R1, R3: OK | no | no | fourth round; `0438` on the test database before its deploy; try on an iPhone |
| PB1 | Attached files in services and posts, follow-up | B4 | #1285, merged through #1288 `b0f32961` | `a9cc2e3a` | all checks green in #1288 | R1: OK | no | – | #1288 |
| PB1 | **Third joint check** (#1274 last commit, #1283, #1286, #1285, #1265, #1289, #1273, #1255, #1276) | O | #1288, merged `b0f32961` | `85fcb989` | all checks green; browser 8/16 failed once on a closed connection in the test itself (fix: #1295) and passed on the same commit | parts reviewed on their own; one joined line in the product page (key and viewer, both kept) | no | no | deploy when the pause ends |
| PB1 | **Fourth joint check** (#1284, #1281, #1290, #1270; next #1296, #1295) | O | #1293 | see PR | full check not started (pause) | parts reviewed on their own | no | no | main, #1296, #1295, full check, `0438` on the test database, merge |
| PB1 | Test: intercepted reads survive one closed connection | O | #1295 | `0b350eae` | held | R1: code OK, last run pending | tests only | – | fourth round |
| PB1 | Test: public picture spec checks its own cards | B5 | #1296 | `552b86f9` | held | R2: OK | tests only | – | fourth round |
| PB1 | Test: event series on every day of the year | B5 | #1294 | `13b85b72` | held | R3: to read | tests only | – | review; before 28 Feb |
| PB2 | Renaming a ministry keeps a chosen public name | B2 | #1292 | `405a8480` | held | R1: changes (both settings screens still overwrite it) | no | no | B2, then R1 |
| PB1 | Old broken uploads make room, migration `0439` | B2 | #1297 | `66469d0a`, to be renumbered from `0440` | held | R1, R3: to read | no | no | reviews, Neon check |
| PB1 | Task board follow-up: repeating task, wording, undo | B4 | #1298 | `18cd4d08` | held | R1: to read | no | no | review |
| PB1 | **Founder, 1 Jan, from a phone on `705b4069`, first after the pause:** (1) Directory shows no map while no church is listed: `churches-screen.tsx:145` `map = initial.length > 0 && …`; the map must always show, the "no churches yet" words on it. (2) Form editor on a phone: Undo and Redo leave the top row (into the menu, as in the newsletter editor), the three-dot menu sits right of Publish, with clear space between them; same order in the other phone editors. (3) Seen by O in the same picture: the sticky Build/Settings/Preview bar has square edges over the rounded panel (`form-editor.tsx:233`) | B2 (1), B1 (2, 3) | – | – | – | – | – | founder: the other listed fixes are correct | not started (pause) |
| PB1 | Saved when the pause began: #1247 `e3171a40` R2 OK; #1298 `18cd4d08` R1 OK; #1296 R2 OK; #1295 R1 OK; #1291 `6ac5a7d7` R1, R3 OK; #1292 `904596ee` R3 OK before the screen fix, R1 to re-read; #1297 `104259e4` (`0439`) R1 to re-read, R3 to read; #1294 one line (date formatter built once); #1299 `603e3e27` typing in long lessons, #1300 `7f6baf17` fundraiser page, #1301 `28918917` download limit: to review; `claude/pb1-budget-currency` `92ae4b68` (`0441`) unfinished, not tested; phone top row #1302 `7d2f4cc7`: pictures with the founder, R2 and R3 to review | all | see left | – | held | – | – | – | – |
| PB1 | Waiting list after the pause: one back button (two arrows on a community post, event editor header, Organizations by direct link), white strip in a new reading plan, form search icon, fundraiser "unsaved changes", profile name warning, booking code, double team invitation, double tap on a free course, first link in bio with the same name | B1–B4 | – | – | – | – | – | – | given out, not started unless a PR exists |
| PB1 | At large text the writing tools and Back stay usable | B3 | #1289, merged through #1288 `b0f32961` | `dee736e4` | all checks green in #1288 | R2: OK | no | no | follow-up: tool row in the article editor |
| PB1 | Social media pictures, GIFs and Office files are confirmed by the server | B2 | #1290 | `6215a0f1` | held, fourth round | R1, R3: OK | no | – | posting stays off; follow-up: old broken uploads make room (`0440` if needed) |
| PB2 | Identity contract (document): ministry and person | B2 | #1291 | `6ac5a7d7` | held | R1: OK; R3 to read again (renaming overwrites a chosen public name; O decided: the chosen name stays) | – | – | B2: document and small fix |
| PB1 | Community follow-up on events (details private), migration `0439` | B5 | – | – | – | R1, R3 when pushed | no | no | build |
| PB1 | Clean-up of unused community files, migration `0442`, off like the whole schedule | B5 | – | design agreed | – | two reviews and the Neon check | – | – | after `0441` |

| PB2 | **Founder-approved Ministry Home: Minimal metrics** — flat four-count overview, compact rows and soft-tinted favorites; see [handoff](handoff-codex.md#ministry-home-redesign--minimal-metrics-founder-approved). Existing Home/navigation scope, point 56; no duplicate drawer work | O to assign | – | – | – | independent review + founder screenshots | no | no | reconcile #1384/#1375 and current owners before building; Tasks shared component must remain unchanged |

## Points 48 to 51: what was really walked through (B4, 31 December)
On a local copy of `main` with synthetic accounts: 29 browser tests and 163 database tests. Not the test site, not a real phone.

| Point | Works | Fails, being fixed | Not tested yet |
|---|---|---|---|
| 48 volunteers | team, shift, assign, answer, cancel with notice, reminder, own rota, conflicts, permissions | a team made twice after a lost answer (#1239) | editing a plain shift and its notice, repeated assign, a volunteer's open screen after a change, another time zone |
| 49 services | create, reorder, files, share, volunteer view, competing edit, slow or failed save | a service or saved order made twice (#1239) | reload with a part open, reorder then share again |
| 50 check-in | tap, code, offline queue and replay, undo, roles, capacity, waiting list | – | "Going again keeps the pass" and "Mark as going" twice (fixed in #1192, no test), the real server behind the browser test; camera and two devices need real phones |
| 51 money | gifts, expenses, void, refund, correction, recurring, pledges, history, budget, export, currencies apart, bank import without duplicates | project spent stays 0 in a ministry that does not use USD (`0438`) | – |

## Older open pull requests, compared with `main` on 31 December
| PR | What `main` still lacks | Decision |
|---|---|---|
| #1117 dock pins and unread | 1 commit, 7 files, conflicts | B1 ports what still reproduces, then O closes it |
| #1152 accessibility | 1 commit, 46 files, conflicts in 2 | B1 brings it up to date |
| #1125 Harvest staff screens | 1 commit with a migration that needs a new number | B5 ports it now, number `0437`; two reviews |
| #1120 send once | ported in #1212 | closed 31 Dec: nothing left |
| #1123 cleanup schedule | ported in #1214, stays off | closed 31 Dec: nothing left |
| #1209 checks plan | one document; work merged in #1210 | closed 31 Dec |
| #1215 beta preparation brief | one document | keep as draft |
| #1223 production sender preparation | 5 commits | stays draft: production |
| #1189, #169, #61 | separate subjects | not part of this |

## Waves
| Wave | Exit | State |
|---|---|---|
| PB0 reconcile and baseline | ledger, file ownership, measurements | ledger done; measurements open |
| PB1 shared foundations | contracts merged, green, reviewed, on the test site | running |
| PB2 navigation and consolidation | drawer, dock, Home, Public, Workspace, Finances, Products hubs | waits for PB1 |
| PB3 feature journeys and public pages | link in bio, courses, products, social, communities | waits for PB2 |
| PB4 measured speed | targets met on a real device | waits for PB3 |
| PB5 acceptance and security | evidence for every §11 item | waits for PB4 |

## Done since 27 December
#1172, #1182, #1183, #1187, #1188, #1190–#1196, #1208, #1210, #1212–#1214, #1216–#1219, #1221 (built, switched off), #1222, #1224. What each one covers is in the reconciliation table of `test-site-feedback.md`.
