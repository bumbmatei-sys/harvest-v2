# Smooth section swipe (Phase 8, step 3)

Founder's staging test (12 Dec 2026): swiping left and right between the top section pills on a phone felt laggy. Step 1
(`2026-12-13-speed-baseline.md`) found why from the code: the finger-following part was already smooth (transforms through refs in
`requestAnimationFrame`, no React state while the finger is down), but after the release `phone-nav/section-swipe.ts` started a View
Transition and waited inside it for the new section, up to 1.2 s. While a View Transition waits, the browser shows a still picture of the old
page, so every section that takes a while on the server looked like a frozen app.

## What changed

- **The release never waits for the server.** The page carries on from where the finger left it, at the finger's speed (the existing
  momentum-matched 280 to 380 ms slide from `src/lib/section-swipe.ts`), while a placeholder slides in from the same side. The router starts
  fetching the new section at the same moment.
- **The new section replaces the placeholder once its address has changed and the slide has ended** (a 150 ms cross-fade), so the section's
  own render never lands in the middle of the slide on screen (see "What the logs showed" for what that means for a slow section). The slide runs through the Web Animations API on transform only (opacity only under reduced
  motion), which the browser keeps moving even while the page renders.
- **The placeholder** is the shared list skeleton (`src/components/list-skeleton.tsx`, the same one the CRM list loading screens use), shown
  by `src/components/phone-nav/section-placeholder.tsx`. It is empty at rest and rendered on demand, so no page carries a second skeleton and
  showing it re-renders only that small part, never the shell.
- **The pill highlight leaves with the content** at release instead of waiting for the server.
- **Nothing is left hidden or shifted:** a redirect, the dock, the back button or any other address ends the change at once, and a section
  that has not rendered after 8 s gives the old one back (staging section changes measured up to 2.4 s on 13 Dec). If its answer comes later
  still, it opens without the slide. Losing the connection ends the slide and shows the old section at once; the router's request then fails
  and the router falls back to a full page load, which shows the offline page, as it did before.
- **The pills keep working while a section loads** (follow-up after review): a tap on another pill moves the request there and keeps the
  placeholder and highlight on it. Under Next 16 the section that was replaced can still commit first (a prefetched section commits its
  address at once and only waits for its data), and in CI the tapped one then never followed, so the swipe asks for the tapped section again
  when that happens. A tap on the section still on screen gives it back at once, and returns to it if the replaced request lands anyway.
- The View Transition CSS is removed from `src/app/globals.css`. Gestures are unchanged: sideways only after a 10 px lock, never in
  sideways scrollers (wide tables), carousels, drag handles, editors, text fields, menus or overlays, and vertical scrolling stays with the browser.

## What the logs showed (PR 578, 14 Dec 2026)

A timeline recorded in CI (`tests/e2e/phone-section-swipe.spec.ts`, every address and placeholder change per frame, every section request and
every click) showed two things the first measurements did not:

- **A prefetched section takes its address about 70 ms after the release, before its data.** Under Next 16 a section whose route was
  prefetched (the swipe prefetches both neighbours, and the pills are links that prefetch) commits its address at once with what the prefetch
  holds (87 characters of text in the test) and fills in the rest when its data arrives. The swipe counts the address as arrival, so the
  placeholder gives way when the slide ends, and the section's own content appears as its data comes in. The placeholder therefore covers the
  slide, not the whole server wait. Covering the rest is the job of the per-section loading outlines (Phase 8 step 4), which Next shows in that
  same moment. This is also why the "content" times above vary between runs: they time the end of the slide, not the section's data.
- **A touch tap straight after a swipe produced no click at all** in CI's Chromium (logged with a document-level listener), so the earlier
  failure of the pill-tap test said nothing about the app. The test now sends the click to the link itself.

## Why not Embla

The roadmap row suggested rebuilding the swipe on the Embla carousel that is already installed. Embla moves a track holding every slide with a
permanent transform. Here the slides are whole routes: the neighbouring sections are not rendered until they are opened, and a permanent transform
on the page would change how the 30 files with fixed-position parts and the 27 with sticky parts inside pages behave (a transformed ancestor
becomes their containing block). The freeze was not in the drag but in the wait after it, so the fix keeps the measured drag and removes the wait.
Embla stays where it fits: `SwipeTabs`, the link-in-bio gallery and the carousel.

## Measured

`tests/e2e/phone-section-swipe-freeze.spec.ts`, Chromium in CI at 390x844 with real touch events, six swipes alternating forward and back, each
section page held back by the server for 800 ms (a slow staging round trip). motion: release until the page visibly moves. content: release
until the new section is on screen and still. longest frame: the longest gap between frames in the 2 s after release.

| | median motion | median content | median longest frame |
|---|---|---|---|
| Before (main at `42e69a5`) | 882 ms | 1,265 ms | 850 ms |
| After (`20905d8`) | 32 ms | 1,015 ms | 17 ms |

Before, per swipe (motion / content / longest frame, ms): 915 / 1,298 / 883, 65 / 448 / 33, 882 / 1,265 / 850, 49 / 432 / 17, 882 / 1,265 / 850,
65 / 449 / 17. The forward swipes froze for the whole server wait; the swipes back to the first section were served from the router's cache.

After, per swipe: 32 / 1,049 / 17, 32 / 566 / 17, 32 / 1,015 / 17, 32 / 566 / 17, 32 / 1,015 / 17, 32 / 566 / 17. The page now starts
moving two frames after the release on every swipe and no frame is late. A forward swipe shows the new section 250 ms sooner, because the
View Transition's own capture and slide no longer come on top of the server wait. A swipe back to a cached section shows it about 120 ms later
than before (566 instead of about 450 ms), because the new section now waits for the slide to finish instead of appearing mid-slide; the page
is moving during all of that time.

The content times vary between runs: in the separate review's run on the same head, every swipe showed its section after 565 to 582 ms, so
the 800 ms hold did not apply to that run's section requests (probably served by a fuller prefetch). The motion and frame figures were the same
in both runs; the held-response test in `tests/e2e/phone-section-swipe.spec.ts` covers the slow-server case on every run.

What this does not measure: frame rates and touch latency on the founder's phones (no phone here), and staging's real server times (the Web
Vitals reporter's NAV per section, `2026-12-13-speed-baseline.md`, gives those). The content time still includes the server: making sections
answer faster is the server work in step 2 and the loading outlines in step 4.
