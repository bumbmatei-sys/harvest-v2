# Lots of data and odd data

Tried on 26 December 2026 on package 14 (`26da84a0`) by a reviewer: one made-up ministry with 5,000 people, 10,000 gifts, 300 events, a community of 3,000. Tick a line with its PR.

## Before `main`: wrong money, wrong days, cut off or stuck

- [ ] 1 A corrected gift counts twice on last year's statement: the undo is dated today, not the gift's day (`server/fundraising.ts`, `correctGiftFor`)
- [ ] 2 With more than 100 projects, an old project's Budget opens another project's budget (`money-page.tsx:34`)
- [ ] 3 A gift to a project outside the newest 20 shows "General", also on the statement (`giving-page-data.ts:15`)
- [ ] 4 Dates are shown by the UTC day unless a screen says otherwise (`i18n/request.ts:23`): articles, "Added", the permission form
- [ ] 5 The events list stops at 199 without a word
- [ ] 6 A post stops at comment 500, the newest never show (`community-forum.ts:167`)
- [ ] 7 Exports with more than 5,000 gifts are refused, also the year file for givers
- [ ] 8 Receipts and statements print "?" for letters such as Ł, a curly apostrophe, and Arabic, Korean or Greek names (`server/pdf.ts`)
- [ ] 9 Community members stop at 1,000, and in a big community a banned person can't be found to unban (0040); the chat says 2,000 members for 3,000
- [ ] 10 A newsletter to more than 5,000 people is blocked without a reason (`recipients.ts:36`)
- [ ] 11 Project pickers in Giving offer only the newest 20
- [ ] 12 A project can be given a currency in which money can't be recorded
- [ ] 13 Recurring gifts become due by the UTC day; "The link opens…" is in UTC without saying so
- [ ] 14 A refund falls in another month on Home and Givers than on Gifts and the ledger
- [ ] 15 A fundraiser counts at most 200 gifts and pledges; a project's money list stops at 2,000

## Slow (measured on a development server, order counts, not seconds)

- [ ] 16 Givers 11 s (all rows at once), Gifts 9 s, Calendar 7.5 s, a person 7 s, Home 7 s, Finance 3.5 s: with U01-10

## End list

- [ ] 17 Searching "Stefan" doesn't find "Ștefan"
- [ ] 18 A name starting with an emoji shows a broken character in its circle
- [ ] 19 File search and pickers look only at the newest 100 (one 60), docs at 500
- [ ] 20 Home shows giving in one currency only

Good: totals of people, tasks, articles and gifts; long, right-to-left and one-word names; repeating events when the clocks change; services, shifts and tasks in the ministry's zone; sums in whole cents per currency.

Not checked: Auckland in the browser, 500 files, 3,000 real member profiles, forint or rupiah on screen.

## Rules for the fixes

- A correction belongs to the day of the gift it corrects, with today's date kept in the history. A refund is real money going back and keeps its own day.
- A list is never cut off silently: it loads more, or says so and offers a filter that helps.
- A picker that can't show everything searches on the server.
- A day is the ministry's day; on a personal page it is the person's.
