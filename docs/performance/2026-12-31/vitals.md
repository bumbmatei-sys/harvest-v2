Commit defddf18, 2026-12-31T17:26:53.099Z. Pixel 7, processor 4x slower, 150 ms latency, 1.6 Mbps down. Median of 3 cold loads. Targets: LCP < 2500 ms, CLS < 0.1.

| Screen | TTFB ms | LCP ms | without the glass picture | controls answer ms | CLS | kB | Scroll: frame p95 ms | frames over 25 ms |
|---|---|---|---|---|---|---|---|---|
| Home | 526 | 8220 | 1824 | 6216 | 0.000 | 1310 | 17 | 0% |
| People | 152 | 7596 | 2064 | 6205 | 0.013 | 1200 | 83 | 31% |
| Giving | 152 | 7448 | 1436 | 5475 | 0.000 | 1148 | – | – |
| Campaigns | 152 | 7420 | 1404 | 5587 | 0.000 | 1161 | 383 | 50% |
| Calendar | 441 | 8152 | 1756 | 6103 | 0.000 | 1183 | – | – |
| Social | 152 | 7612 | 1444 | 5957 | 0.000 | 1305 | – | – |
| Newsletter | 489 | 7648 | 6216 | 5788 | 0.003 | 1268 | 17 | 0% |
| Store | 152 | 7112 | 1416 | 5338 | 0.000 | 1103 | 17 | 0% |
| Tasks | 152 | 7440 | 1780 | 5955 | 0.013 | 1156 | 17 | 0% |
| Communities | 152 | 7560 | 1412 | 5596 | 0.000 | 1141 | – | – |
| Community feed | 276 | 7896 | 1600 | 5362 | 0.000 | 1279 | 17 | 0% |
| Free app home | 796 | 7256 | 2084 | 5897 | 0.000 | 1123 | 17 | 0% |
| Gifts | 370 | 1668 | 1668 | 6181 | 0.000 | 968 | 100 | 21% |
| Givers | 688 | 2008 | 2008 | 16862 | 0.000 | 1290 | 6300 | 57% |
| Finance | 300 | 1628 | 1628 | 6396 | 0.000 | 1118 | 100 | 19% |
| Docs | 243 | 1548 | 1548 | 7106 | 0.000 | 960 | 417 | 52% |
| Events | 1157 | 2468 | 2468 | 7831 | 0.000 | 935 | 3700 | 50% |
| Inbox | 152 | 7584 | 6396 | 5675 | 0.013 | 1197 | – | – |
| Files | 152 | 7220 | 1456 | 5559 | 0.000 | 1146 | – | – |
| Settings → `/workspaces/[tenantId]/home` | 600 | 8692 | 1904 | 6165 | 0.000 | 1312 | 17 | 0% |

Warm bottom-tab taps (33 taps): next paint p75 64 ms, p95 72 ms; new address p75 605 ms, p95 731 ms (9 changes). Targets: warm feedback p95 < 100 ms, INP about 200 ms.

Home misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

People misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `main#main-content .min-h-0.flex-1.overflow-y-auto`.

Giving misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Campaigns misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Calendar misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Social misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Newsletter misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `section[data-testid] .flex.flex-col.gap-1`.

Store misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Tasks misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Communities misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Community feed misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Free app home misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Inbox misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `main#main-content .min-h-0.flex-1.overflow-y-auto`.

Files misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.

Settings misses a target. Largest paint: `div[data-variant][data-rim] .lg-glass`. Largest shift: `none`.
