# Speed and lots of data, before the merge into main (26 Dec 2026)

Preparation round on package 15 (`a3199589`), production build, one 4-core machine, local database, made-up data. Phone: Pixel 7 emulation,
processor 4x slower, 150 ms latency, 1.6 Mbps down. Lab numbers, not field data and not a real phone. Big ministry: 5,000 people, 20,000 gifts,
300 events, 1,000 community members with 500 posts, 200 docs, 100 projects (`tests/perf/big-ministry.ts`; one cold load per screen).

"Main content" is the largest paint without the glass material's own picture (see the first item of the short list).

## Targets

| Target | Demo ministry | Big ministry, package 15 | Big ministry, with the gift access fix (#1143) |
| --- | --- | --- | --- |
| Answer to a tap under 100 ms (warm, p95) | 112 ms, **misses slightly** | 96 ms | 88 ms |
| INP p75 under 200 ms (typing, four editors) | 96 to 160 ms | not measured | not measured |
| Warm navigation under 500 ms (p75) | 412 ms | 12,354 ms, **misses** | 637 ms, **misses** |
| Main content under 2.5 s | 18 of 20 screens (Newsletter 5.7 s, Inbox 6.4 s) | 10 of 20 | 17 of 20 (Home 2.66 s, Events 2.72 s, Inbox 6.2 s miss) |
| Layout shift under 0.1 | all (worst 0.013) | all | all |

## Server and screens, big ministry (main content, ms)

| Screen | Package 15 | With #1143 |
| --- | --- | --- |
| Home | 18,436 | 2,660 |
| Gifts | 20,184 | 1,660 |
| Givers | 24,636 | 2,208 |
| Calendar | 14,064 | 2,208 |
| Finance | 7,816 | 1,528 |
| Newsletter | 6,888 | 2,116 |
| Events | 2,996 | 2,720 |

## Many people at once (demo ministry, one server process, 60 s each)

| People | Requests per second | Median ms | p95 ms | p99 ms | Errors | Most database connections |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 6.0 | 149 | 285 | 326 | 0 | 6 |
| 20 | 10.8 | 1,602 | 3,818 | 4,139 | 0 | 5 |
| 50 | 11.1 | 3,772 | 9,093 | 9,515 | 0 | 5 |

Each person asks for one page after another without pause, and the load runs on the same machine, so this is a ceiling for this machine, not for the
hosted platform. The server holds at most 5 database connections per process (`src/db/pool.ts`).

The dock's unread request: 81 ms, 26 database queries, 16 bytes; asked at most once a minute across page changes.

## Editors with heavy content (phone, 4x slower processor)

| Editor | Content | Ready to type | Key to paint p75 | p95 |
| --- | --- | --- | --- | --- |
| Doc | 1,500 paragraphs | 4.2 s | 120 ms | 192 ms |
| Course lesson | 30 lessons of 100 paragraphs | 5.1 s | 144 ms | 224 ms |
| Newsletter | 45 text parts (limit 50) | 7.8 s | 96 ms | 136 ms |
| Public page | 20 text blocks (the limit) | 5.2 s | 160 ms | 240 ms |

## Compared with 22 December (`2026-12-22-u01-10.md`, demo ministry)

Better: Social 6.4 s to 1.4 s; Newsletter layout shift 0.25 to 0.003. Worse: transfer per screen is up (Home 980 to 1,254 kB, People 878 to 1,147,
Calendar 844 to 1,124); main content on Home 1.14 to 1.50 s. New: the glass picture now counts as the largest paint at 6.4 to 8.9 s on most screens.

## Short list (none is a "must")

1. The bottom bar's glass picture arrives after all scripts and Chrome counts it as the largest paint: 6.4 to 8.9 s where the content is visible at
   1.4 to 2.0 s. Field LCP would report the later figure.
2. Controls do not answer until 5 to 7 s on a cold load on a slow phone (0.9 to 1.4 MB of transfer); links work before that. Givers with 5,000
   people: 21 s.
3. Inbox shows its content at 6.4 s, after the scripts.
4. `/communities/[slug]/events` runs 1,077 database queries with 1,000 members (1.1 s on the server).
5. Scrolling long lists drops frames with the big ministry (Events, Tasks, People; single headless samples, not steady between runs).
6. Newsletter dashboard reads all contacts twice (0.8 s each at 5,000 people).
7. Reading, not a speed item: an email stored in the old block-list format opens as an empty one in the editor and the first change would replace it.
   No screen writes that format now (the server's `starterId` option and older data do).
8. 20 or more people at once on one server process wait in line: p95 3.8 s at 20, 9.1 s at 50, no errors.

## How to repeat

`npm run perf:bundles`, then `npm run perf:vitals` (`HARVEST_PERF_BIG=1` for the big ministry), `npm run perf:navigation`, and
`npx tsx --import ./scripts/server-only-node.mjs tests/perf/measure-load.ts` or `measure-editors.ts`.
