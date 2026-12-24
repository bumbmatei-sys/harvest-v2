# Reading plans: new design

Founder, 23 Dec 2026, with 14 screenshots of a Bible app he likes ("For Bible plans follow this design"). Follow its layout and flow closely; colours, type, chips, header, glass and corners are Harvest's (the theme colour where the reference has red). Never copy its name, texts or pictures. Phone first, desktop too (1440: same shell, shelves as rows, plan page in two columns, reading column centred). Light and dark.

## Screens

1. **Plans** (Bible > Plans). Big title "Plans", search at the right. Chips: My plans, Find plans, Saved, Completed.
   - *Find plans*: a swipeable carousel of large 16:9 covers on top (neighbours peek in, save icon and title under the cover, small dots). Then shelves "Title / See all >" with square covers and a small "5 days" above the title. Then two rows of coloured topic tiles that swipe sideways (Love, Healing, Hope, Anxiety, Anger, Depression…). Then a row of outline chips (New, Relationships, New Testament…). Then shelves per Bible book and topic, three rows per page swiping sideways: square cover, "7 days", title (two lines), Start pill. A shelf shows only when it has real approved plans.
   - *My plans*: running plans with cover, title, "Day 2 of 5", thin progress. With none: one large card with a mosaic of real covers fading into it, an icon, "No plans yet", one line and "Find a plan" (with no covers, our drawing).
   - *Saved*: rows with a 76px cover, days, title, Start. *Completed*: the same rows, a tick on the cover, the finish date and the person's own stars if given.
2. **Plan page.** Full screen, round glass Back left and Share right over a soft blurred tint of the cover. Large cover, title, ministry with its logo (opens its page). Three equal cells with thin lines between: "5 days", Save, Sample (reads day 1 without starting). Description in three lines and "more". Related plans (same topic or book). Start fixed at the bottom. "Read by 120 people" only from five. No "trending" or other made-up claims.
3. **Start.** Full screen "When do you want to start?", a Start date row (Today, or pick a day) and one wide "Start plan" button at the bottom. The reference's "With friends" and "Visible to friends" are left out completely: Harvest has no friends yet, and no "coming soon".
4. **Overview.** Round X left, title Overview, ••• right. Cover, then a sideways row of day tiles (number and date; today outlined with its date in a pill; a tick when read). "Day 1 of 5" and a small "On track" pill. Behind: no blame, a "Catch up" pill that moves the remaining dates to start today. A list: circle or tick, Devotional, then each passage with its version, chevron. A wide "Start reading" / "Continue" at the bottom.
5. **Reading.** A "^ Day 1" pill left (back to the overview), the title in the middle with "1 of 4", ••• right. Devotional in serif reading type with a large heading and generous lines. A passage shows only its verses, a large light chapter number, the licence line as a small pill where the version needs one, and "Read full chapter".
   - **The parts are pages** (founder correction). Devotional, each passage and "Day complete" are each their own page, stacked vertically. A part is read by scrolling; scrolling on at its bottom brings in the next part, up to "Day 1 complete". Scrolling back at the top of a part goes to the previous one, at its end.
   - The small bar at the right edge is the way through the day's parts, not a scroll position: one dot per part; the current one is a longer white pill with a small dark mark that moves down as that part is read. With many parts the outer dots get smaller. The title and "2 of 4" change with it.
   - Native scroll with CSS snap: one scroll container, each part at least one screen tall, `scroll-snap-type: y proximity` or equal, so a long devotional never jumps or sticks halfway. Touch events are not hijacked. A short passage takes one small swipe. A normal fling at the end of a long text stops at the end first; the next swipe goes on. A part is ticked when its end was reached, and can be unticked in the overview.
   - Without swiping: the dots together are one 44px-wide touch area, arrow keys and Page Down work, screen readers get "Part 2 of 4" and a "Next part" button; reduced motion jumps without sliding. On desktop the same with the wheel, and the Next part button is visible.
   - "Continuous scrolling" in Text settings: on (default) as above; off: no snapping between parts, only the Next and Previous part buttons at the end of a part.
   - No play button.
6. **Day done.** Small cover with a tick, "Day 1 complete", "Continue to day 2", Share. Last day: "Plan complete" and five stars for the plan (optional).
7. **•••**: Text settings (the reader's sheet: size, line height, font, page colours, plus Continuous scrolling), Share, Plan settings, About this plan, Stop this plan (red; the confirmation says progress is removed).
8. **Plan settings.** Cover, title and a small lock "Private". A reminder switch with a time. A card "Day 1 of 5", start and end date, a progress line. Stop this plan.
9. **Ministry editor and staff review.** A cover (from the phone or Files), up to three topics from a fixed list, and per day a devotional title and text and passages. All of it is part of what Harvest staff approve; a change to an approved plan is reviewed again, as today. With no cover, Harvest draws one from the title in our illustration colours.

## Rules (from the plan approval)

- Stars are private: only the person sees them, and there is no average anywhere.
- The reminder is in the app only (no push, no email), in the person's own time zone.
- A ministry's edit of a published plan never moves or loses a reader's finished parts (part keys stay stable), and staff approve the edited version before readers see it.
- A withdrawn plan leaves Find; people already reading it keep their own progress and see "This plan is no longer available".
- Followers: the ministry never sees who reads, only a total from five. Below five it gets no number, only that there are some.
- Each day has its own id, set by the server and kept through moves, removals and edits; progress is stored under it.
- A finished plan stays finished, also when the ministry adds a day later.
- People already following a plan keep their finished days.

## Data

Migration 0330. Cover, topics and devotionals live in the plan's JSON (validated and capped). The person's row holds the start date, finished parts per day, finished at, stars and reminder time; a new table holds saved plans. Each personal table gets `account_guard_table`, export and deletion, forced row security, owner only. Restore kinds "stopped plan" and "saved plan removed" are approved (added with #860).

## Not in this work

Audio or play (needs recordings), friends, plan language.

## Reuse

The phone detail header, glass round buttons, chips, shadcn Carousel and AspectRatio, Item, Progress, the reader's text and settings, PhoneMoreSheet, back-closes-first. New visual pieces only from `src/components/ui`, shadcn or the kit, named in `docs/ui-sources/<pr>.md`.

## Proof

One browser journey (find, save, start, read a day, day complete, settings, stop); catching up; a long devotional to its end, on through passage 1 and 2 to day complete and back, with the bar and title following; a second person can read none of it; a plan withdrawn by staff. Pictures: every screen at 390 light and dark; Find, plan page, overview and reading at 1440; several made-up plans with different covers.
