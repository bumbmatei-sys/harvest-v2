# Speed measuring

Synthetic data only. Not for merging: copy `tests/perf/zz-*` into your own branch's folder, run, and delete them again.

## Run
```
npm run build        # the production build of the head you measure
export TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/harvest_test   # a local Postgres; leave it out to use the embedded one
ZZ_PROF=normal ZZ_OUT=out npx tsx --import ./scripts/server-only-node.mjs tests/perf/zz-moves.ts   # about 12 minutes, writes out/moves-normal.json
ZZ_PROF=slow   ZZ_OUT=out npx tsx --import ./scripts/server-only-node.mjs tests/perf/zz-moves.ts   # about 15 minutes
node speed-measure/table.cjs <before normal> <before slow> <after normal> <after slow>
```
Only some moves: `ZZ_MOVES='^Drawer: Docs$|^An event'` (four rounds; take the middle of the last three).

Run before and after on the same machine with nothing else running. One run differs by up to a fifth from the next.

| Script | Measures |
|---|---|
| `zz-moves.ts` | the most used moves inside the app, and back from each |
| `zz-shell.ts` | the shared cost: pages without the app's frame, an empty ministry and the full one (slow phone); writes CPU profiles |
| `zz-home.ts` | Home's very first opening: readable, a tap works, complete; both phones, middle of 5 |
| `zz-when.ts` | which scripts are in the page and which come later |
| `zz-first.ts` | the scripts of a first opening: size, how much ran, what is in every ministry page |
| `zz-comm.ts` | a community as host and as member; table: `node speed-measure/communities-table.cjs <folder>` |
| `zz-sql.ts` | the slowest database questions of 17 pages |
| `zz-probe.mjs` | loaded by the others: counts each request's database questions |

## What the words mean
- Data: `HARVEST_PERF_BIG=1` of `tests/perf/big-ministry.ts` (5,000 people, 20,000 gifts, 300 events, 200 documents, 100 projects, 500 posts), set by the scripts.
- Phone: Pixel 7 in Chromium. Normal = 10 Mbit, 60 ms, 2x slower processor. Slow = 1.6 Mbit, 150 ms, 4x slower processor.
- first / second: first and second visit in the same session. The table shows the second.
- `sign`: first visible answer to the tap. `skel`: a loading picture. `url`: the address changes (the new page is committed).
- `content`: the last change inside `main` or a dialog, or the last moment a loading picture was still shown.
- `srv`, `q`: server time and database questions of the page request. `apis`, `apims`: reads after it. `tbt`: time the phone was blocked (long tasks, over 50 ms each).
- `settled: false`: the page was still asking after 20 seconds.
