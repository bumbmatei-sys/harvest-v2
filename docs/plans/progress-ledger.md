# Progress ledger

The working memory of the build. If a conversation is lost, start here, then check live GitHub: a line here is a record, not proof. The orchestrator (O) keeps it. Last update: **31 December 2026, 21:15 UTC**.

## Read in this order
1. `CLAUDE.md`, `CONSTITUTION.md`.
2. This file.
3. [Master handoff](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8233638670) and [waves PB0–PB5](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8234108803), then the later comments of #1165. The newest founder decision wins.
4. [The founder's numbered list and launch checklist](test-site-feedback.md) (on the branch of #1165), and [infrastructure PRD §§11.1–11.3](../prd/cloudflare-infrastructure-migration.md).

## State
| Item | Value |
|---|---|
| `main` | `bb7ebcbb` (#1227) |
| Test site | `ce6ad0c8`, deployed 30 Dec; everything merged on 31 Dec is on `main` but not there yet |
| Test site database | up to date, last migration `0436` |
| Next free migration | `0439`; `0437` is given to B5 for #1125, `0438` to B4 for project totals in the ministry's currency. O gives out numbers, ask first |
| Current wave | PB1 (shared foundations) |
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
| PB1 | Files with a fixed name are kept by the browser | B5 | #1226 | `0173ae8e` | browser 16/16 red: offline files still on the device after a session ends (session-end.spec.ts) | R1: OK | no | no | B5 finds the cause, also on `main` |
| PB1 | One upload helper; photos up to 40 MB, never refused for pixels at 10 MB or less | B2 | #1227, merged `bb7ebcbb` | `ef49e159` | green | R1: OK, R3: OK | no | no | a very large photo on a real phone |
| PB1 | Article pictures in feed and blogs | B3 | #1228, merged `d009a1c9` | `d40f3ee2` | green | R3: OK | no | no | – |
| PB1 | Newsletter signature and team pictures, "Fix" links, goal bar | B3 | #1229, merged `bce12285` | `486de764` | green | R2: OK | no | no | – |
| PB1 | One person field in giving | B4 | #1230, merged `7d3f5956` | `3fce52c8` | green | R1: OK, R2: OK; founder approved the look 31 Dec | no | no | – |
| PB1 | Tests: automatic-message race and ministry isolation no longer fail by chance | O | #1231, merged `a8eb35c8` | `58f5f152` | green | R1: OK | tests only | – | "revoked admin" test in the same file has the same race: B5 takes it along |
| PB1 | Speed baseline (measurements only) | B5 | #1232 | `ef37ea4f` | stopped by O to free places | read by O | documents | – | run again when the fixes are through |
| PB1 | Both text boxes of one part keep the same words; saving leaves the cursor | B3 | #1233, merged `bbca452b` | `7fcef000` | green | R3: OK; also tested together with #1229 | no | no | typing with a real phone keyboard |
| PB1 | No extra space under a Save bar in sheets and at the end of full screens | B1 | #1234, merged `9cdfcc06` | `e52b858a` | green | R2: OK | no | no | – |
| PB1 | **The founder's white space** (Fundraising, Forms Build and Preview, reading plan editor): `main#main-content` is not `position: relative`, hidden fields make the frame taller than the screen and the app slides up | B1 | – | in work, first priority | – | R2 found the cause; pictures on `claude/pictures-1234` | no | no | the fix; then the founder on the installed app |
| PB1 | Follow-up of #1234: end of Givers and community editor, tablet Save bar | B1 | – | in work | – | – | – | – | – |
| PB1 | Shared picker: no early Create, focus after Clear, search errors with Try again | B4 | #1235, merged `0e8c95bb` | `f91d1f0b` | green | R1: OK, R2: OK | no | no | follow-up: "Already chosen", visible searching, 44 px rows |
| PB1 | Automatic build checks (screens, source rules) | B5 | #1236, merged `37a94b4d` | `0279df74` | green | R1: OK | – | – | small follow-ups |
| PB1 | Browser tests wait for pieces of a page that are still arriving | O | #1237, merged `bcf12e06` | `2f06e83b` | green | R3: OK | – | – | two specs still to move to the helper (B5) |
| PB1 | Restore drill on the current schema | B5 | #1238 | `0014a542` | stopped by O to free places | – | documents | – | read by O; run again when the fixes are through |
| PB1 | Made once after a lost answer: services, orders, teams, shifts, gifts, forum replies | B4 | #1239 | `297cc2d2` | conflict with `main` | R3: changes (the same gift after closing the window is recorded twice; closing while offline leaves the page) | no | no | both, then R3 |
| PB1 | Saving tells the truth in newsletter, forms, automations | B3 | #1240 | `2108e0f5` | browser 4/16 red: contrast on the Ads page, not touched here | R1: OK, R3: OK | no | no | R3 finds the cause |
| PB1 | The editor names the part that stops saving; Fix leads to it | B3 | #1244 | `db95fe30` | running | R3: OK, R2: OK | no | no | checks |
| PB1 | Lessons and sales pages keep every word | B3 | #1246 | `9ed0a508` | stopped by O | R3: changes (closing the sales window during a failed save) | no | no | on top of #1240 |
| PB1 | Short message bar at the bottom center | B1 | #1247 | `77609ce0` | stopped by O | R2: look OK, behavior changes (covers the focused field; moves while scrolling) | no | no | new version; pictures shown to the founder |
| PB1 | Limit on data downloads, switched off | B5 | #1248 | `718c0e49` | waits for #1242 | R1: OK, R3: OK | – | – | stays off until the buttons show its message |
| PB1 | Attached files follow the file's own reading rule | B4 | #1249 | `29d74a2e` | stopped by O, code grows | R1 and R3: not started | no | – | one more place added, then both reviews |
| PB1 | Files screen on the upload helper | B2 | #1250 | `c621b5e3` | stopped by O | R1: OK, R3: changes ("Try again" keeps the first file and the first visibility) | no | no | new version |
| PB1 | A late upload no longer drops another file | B2 | #1251, on top of #1250 | `c51a5de7` | stopped by O | not started | no | no | after #1250 |
| PB1 | Account photo: JPEG accepted (iPhone), migration `0438` | B2 | not open | – | – | – | no | no | after `0437` is in `main` |
| PB1 | Project totals in the ministry's currency, migration `0439` | B4 | not open | – | – | – | no | – | after `0438` is in `main` |
| PB1 | List header: Search, Filters, + (phone; desktop in its own change after it) | B1 | #1243 | `bdeaeccc` | browser 5/16 red: a test and "Select" still use the old menu name | R2: changes | no | no | those; then pictures to the founder |
| PB1 | Read limits for public pictures and calendar links | B5 | #1242 | `9e586f26` | was green; required checks run again (restarted at merge) | R1: OK, R3: second look at two later commits | no | – | merge; values as Worker secrets, set later |
| PB1 | Course, product and attached files on the upload helper | B2 | #1245 | `deb69884` (same code as reviewed `c8cd0c53`) | running | R1: OK, R3: OK | no | no | checks |
| PB1 | Project totals in the ministry's currency (reproduced on `main`: spent stays 0) | B4 | – | in work | – | two reviews and the Neon check | – | – | migration `0438` |
| PB1 | Services: attached files follow the file's own reading rule; task routes follow the board limits | B4 | – | after #1235 | – | two reviews for the first | – | – | – |
| PB1 | Remaining uploads on the helper, in this order: course and product files, Files (PDF), galleries, newsletter picker and ministry logo, communities; social uploads that never finish; slow uploads cut at 30 s; account photo without WebP | B2 | – | – | – | – | – | – | #1227 |
| PB1 | White space on long editors (fundraiser, forms, reading plan) | B1 | #1252 | `5fb727cf` | running | R2: OK | no | no | founder confirms on the installed app |
| PB1 | One editor block schema and save/publish lifecycle: stale second editor, one save lifecycle, name the invalid block, lessons and sales page, caret and geometry, new articles open the block editor | B3 | – | in work | – | – | – | – | – |
| PB1 | Services, volunteers and giving: safe retries and read contracts | B4 | – | – | – | – | – | – | – |
| PB1 | Harvest staff screens, port of #1125, migration `0437` | B5 | #1241 | `8ba479bd` | running; database check on Neon running | R1: OK, R2: OK (`7366e035`) | no | no | checks; then restore branch, rehearse, apply on staging |
| PB1 | Server limits, in small changes: exports, roster, body sizes after measuring | B5 | – | in work | – | two reviews each | – | – | details private |
| PB1 | Map file for the test site | O | – | waits | – | – | no | no | founder's yes for the 3.8 GB upload |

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
