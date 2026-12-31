# Progress ledger

The working memory of the build. If a conversation is lost, start here, then check live GitHub: a line here is a record, not proof. The orchestrator (O) keeps it. Last update: **31 December 2026, 15:10 UTC**.

## Read in this order
1. `CLAUDE.md`, `CONSTITUTION.md`.
2. This file.
3. [Master handoff](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8233638670) and [waves PB0–PB5](https://github.com/bumbmatei-sys/harvest-v2/pull/1165#issuecomment-8234108803), then the later comments of #1165. The newest founder decision wins.
4. [The founder's numbered list and launch checklist](test-site-feedback.md) (on the branch of #1165), and [infrastructure PRD §§11.1–11.3](../prd/cloudflare-infrastructure-migration.md).

## State
| Item | Value |
|---|---|
| `main` | `defddf18` (#1224), checks green |
| Test site | `ce6ad0c8`, deployed 30 Dec; everything after it on `main` is a test-only change |
| Test site database | up to date, last migration `0436` |
| Next free migration | `0437`; O gives out numbers, ask first |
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
| PB1 | New profile picture shows at once everywhere | B2 | #1225 | `695884b1` | running | to do: R3 | no | no | – |
| PB1 | Static files cached, stale page after deploy fixed | B5 | #1226 | `b8ebbcd5` | running | to do: R1 | no | no | – |
| PB1 | One upload helper (first consumers: event cover, image slot) | B2 | #1227 | `c38db2ca` | running; earlier red was two code words read as screen text | to do: R1, R3 | no | no | – |
| PB1 | Article pictures in feed and blogs | B3 | #1228 | `d40f3ee2` | running | to do: R3 | no | no | – |
| PB1 | Newsletter signature and team pictures, "Fix" links, goal bar | B3 | #1229 | `eb780db4` | red: unrelated test failed by chance, cause fixed in #1231 | to do: R2 | no | no | #1231 first |
| PB1 | One person field in giving | B4 | #1230 | `65baf062` | running | to do: R1, R2 | no | no | founder looks at pictures before merge |
| PB1 | Test: automatic-message race check (21 jobs waiting, 20 claimed) | O | #1231 | `aa53e8fe` | running | to do: R1 | tests only | – | – |
| PB1 | Remaining uploads on the helper: courses, Files (PDF), gallery, newsletter, communities | B2 | – | – | – | – | – | – | #1227 |
| PB1 | Shared shell contract and bottom white bar | B1 | – | – | – | – | – | – | – |
| PB1 | One editor block schema and save/publish lifecycle | B3 | – | – | – | – | – | – | – |
| PB1 | Services, volunteers and giving: safe retries and read contracts | B4 | – | – | – | – | – | – | – |
| PB1 | API limits, build hygiene, map file on the test site, restore proof | B5 | – | – | – | – | – | – | – |

## Older open pull requests, compared with `main` on 31 December
| PR | What `main` still lacks | Decision |
|---|---|---|
| #1117 dock pins and unread | 1 commit, 7 files, conflicts | B1 ports what still reproduces, then O closes it |
| #1152 accessibility | 1 commit, 46 files, conflicts in 2 | B1 brings it up to date |
| #1125 Harvest staff screens | 1 commit with a migration that needs a new number | B5, PB1 end or PB3; two reviews |
| #1120 send once | ported in #1212; branch still differs | B4 checks for left-overs, then O closes it |
| #1123 cleanup schedule | ported in #1214, stays off | B5 checks, then O closes it |
| #1209 checks plan | one document; work merged in #1210 | B5 checks, then O closes it |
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
