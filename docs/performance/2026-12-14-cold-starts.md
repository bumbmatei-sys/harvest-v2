# Staging: fresh server copies and the requests that start them (14 Dec)

Matei opened a community on staging at 17:46 UTC on 14 Dec and found it very slow (3.7 s from the tap on his phone, Web Vitals NAV). Workers
Observability for the staging Worker, 17:00 to 18:00 UTC (427 requests), shows why. Read with the Cloudflare telemetry query; nothing changed there.

## What the numbers show

- **One request in seven paid for starting a fresh copy of the server.** 58 of 427 requests used 1.2 to 4.3 s of CPU, nearly all their wall time,
  including requests that do almost nothing (`/manifest.webmanifest` 2.2 s, `POST /api/vitals` 1.9 s). The rest used a median of 115 ms. That is a new
  Worker isolate loading the app's server module (about 40 MB, loaded by the first request since the 12 Dec startup split; see
  `docs/setup/cloudflare-staging.md`, "Startup limit").
- **The community he opened landed on fresh copies twice**: `/workspaces/…/communities/joined/…/forum` 2.1 s of CPU, then `/communities/…/forum`
  3.2 s. Warm, the same pages took 0.15 to 0.6 s.
- **The shell sends bursts of its own requests, and a burst starts several fresh copies at once.** 144 of the 427 requests were Next prefetches,
  most of them the sidebar's links in view, fired together on each page load (17:16:36: six prefetches and two API calls in one second, each on a
  fresh copy at 1.3 to 2.8 s of CPU). A dynamic page without a `loading.tsx` gains almost nothing from that prefetch, since only the layouts above
  it come back. On top, both notification bells (desktop and phone, both mounted, one hidden by width) read the notices on every page change:
  two requests per tap, each of which also tops up due-task notices.

## What changed

- `src/components/intent-link.tsx`: the shell's navigation links (sidebar pages and sections, the logo and the ministry crumb) ask for a page ahead
  only when a mouse points at the link or the keyboard reaches it. The phone tab bar and pills do not prefetch on view; the section swipe still asks
  for its two neighbours, as before.
- `src/hooks/use-task-notifications.ts`: the two bells share one read, and a page change reads again only once the last read is 30 seconds old.
  Marking notices read and changing a reminder switch still read at once.

## What is left

- The fresh copy's own start (1.2 to 4.3 s of CPU) is the larger cost and stays. Cutting it means loading less code per request (the server module
  is one 40 MB file for every route). The next step is to measure what that module spends its start on before choosing how to split it.
