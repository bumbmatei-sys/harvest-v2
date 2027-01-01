# PB1 speed baseline (31 Dec 2026)

Where `main` stands before any speed work. Measured on `defddf18`, production build, nothing changed in the app. Feature queries are left for
PB4; this document only measures. Full tables: [phone screens](2026-12-31/vitals.md), [server work per section](2026-12-31/navigation.md),
[browser JavaScript](2026-12-31/bundle-report.md).

## Conditions

- One 4-core, 16 GB cloud machine, local PostgreSQL 16, `next start` on a webpack production build (`npm run perf:bundles`).
- Made-up data, the big ministry of `tests/perf/big-ministry.ts`: 5,000 people, 20,000 gifts, 300 events, 1,000 community members with 500
  posts, 200 documents, 100 projects, on top of the demo ministry. Signed in as its owner.
- Phone timings: Pixel 7 emulation, processor 4x slower, 150 ms latency, 1.6 Mbps down, median of 3 cold loads; scroll frames from one run.
- Server work: query counts and server time per request. The database is local, so times show server work, not network distance. On
  Cloudflare each query of a request waits for the one before it, so the query count matters more than these times.
- Lab numbers. Not a real phone, not the test site, not real users. Headless scroll frames vary from run to run.

## Home, Community, Inbox, Newsletter, Finance

| Screen | Content shown (ms) | Controls answer (ms) | Transfer (kB) | Queries, section change / full load | Server ms, section change / full load |
|---|---|---|---|---|---|
| Home | 1,824 | 6,216 | 1,310 | 122 / 163 | 367 / 483 |
| Community feed (member) | 1,600 | 5,362 | 1,279 | 76 / 80 | 177 / 241 |
| Communities (ministry) | 1,412 | 5,596 | 1,141 | 15 / 56 | 26 / 80 |
| Inbox | 6,396 | 5,675 | 1,197 | not in the navigation run | not in the navigation run |
| Newsletter | 6,216 | 5,788 | 1,268 | 30 / 71 | 493 / 603 |
| Finance | 1,628 | 6,396 | 1,118 | 23 / 64 | 209 / 288 |

"Content shown" is the largest paint without the glass material's own picture. With that picture, which arrives after the scripts and which
Chrome counts, the reported LCP is 7.1 to 8.7 s on 15 of the 20 screens.

## Navigation

- Warm bottom-tab taps (33 taps): next paint p75 64 ms, p95 72 ms (target under 100 ms: met). New address p75 605 ms, p95 731 ms
  (the 26 December run had a 500 ms target for this: missed).
- A section change sends 4.5 to 308 kB and makes 5 to 127 queries. The most: `/account/communities` 127, Home 122, community chat 90, community
  about 87, community events 82. On Home 122 queries run in 17 rounds across 19 transactions; a joined community's feed inside a ministry runs
  73 queries in 66 rounds, one after another.
- A full page load carries 0.6 to 1.7 MB of HTML and page data, and about 40 queries of layout work before the page's own.

## Page sizes (JavaScript, brotli)

- Framework and bootstrap, every page: 110 kB. Ministry shell, shared by all 137 ministry pages: 470 kB (1.84 MB unpacked). On 13 December the
  shell was 520 kB.
- Largest first loads: blog post editor 909 kB, product editors 878 kB, document editor 857 kB, note editor 767 kB.
- In the shell besides Next itself: all theme definitions 109 kB, zod 97 kB, illustrations 96 kB, app shell 80 kB (minified, before compression).

## What misses, in order of size (for PB4)

1. **Controls answer after 5.2 to 7.8 s on a cold load on a slow phone, 16.9 s on Givers.** Most screens show text at 1.4 to 2.5 s (Newsletter and Inbox at 6.2 to 6.4 s), and taps do
   nothing until the scripts have run. The cause is the shell's size.
2. **Long lists with 5,000 people.** Givers: slowest scroll frames 6.3 s, Events 3.7 s, Docs 417 ms, Campaigns 383 ms.
3. **Events with 300 events:** 986 ms on the server per section change (the same list's full load 1,015 ms); community events 787 ms.
4. **Newsletter dashboard:** 493 ms on the server, content at 6.2 s with a layout shift of 0.003.
5. **Inbox:** content at 6.4 s, after the scripts.
6. **Calendar** 394 ms and **Home** 367 ms on the server; Home's 122 queries are the largest cost on a networked database.
7. **The glass picture** turns a 1.4 to 2.1 s page into a 7 to 9 s LCP for field measurement.

## Against 26 December (`2026-12-26-before-main.md`)

That run used the same big ministry on package 15 with the gift access fix. Home content 2.66 s then, 1.82 s now; Events 2.72 s, 2.47 s;
Inbox 6.2 s, 6.4 s; Newsletter 2.12 s, 6.22 s (**worse**). One lab run each, so only differences of this size mean anything.

## Not measured

- The test site: real network distance, Hyperdrive, Worker cold starts.
- A real phone: frame rates, keyboard, memory.
- Many people at once (`tests/perf/measure-load.ts`) and typing in the editors (`measure-editors.ts`): not repeated today.
- Query counts for Inbox. The Settings row in the phone table redirected to Home, so it is not a Settings measurement.

## Repeat

```
npm run perf:bundles
export TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/harvest_test HARVEST_PERF_BIG=1
npm run perf:navigation
npm run perf:vitals
```
