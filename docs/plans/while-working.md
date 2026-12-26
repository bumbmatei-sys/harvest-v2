# Things change while someone is working

Checked on 26 December 2026 on `ui-rework` `8d1863e6` by a reviewer, with made-up data. "Tried" means in a real browser; "read" means from the code only.

Status: open. Part A must be fixed before the rework goes into `main`. Tick a line with its PR.

## A. Tried: wrong or leaked data

- [x] A1 Someone who uploaded a file can't be removed, leave or delete the account: fixed by #1086, tried again there
- [x] A2 Fixed
- [x] A3 Fixed
- [x] A4 Protected in the code; try it once more on the test site
- [x] A5 Fixed
- [ ] A6 To be tried again before real people join; the details are with the founder
- [x] A7 Protected in the code; try it once more on the test site
- [ ] A8 To be tried again before real people join; the details are with the founder

## B. Tried: lost words or a confusing screen

- [ ] B1 A document put in the bin while someone types: leaving doesn't ask, the words are gone, `docs/doc-editor.tsx:194`
- [ ] B2 A course archived while someone edits: it never says "archived"
- [ ] B3 A removed person reads "Ministry access denied." and never that they were removed
- [ ] B4 A half-written chat message stays in the tab after signing out (not shown to the next person)

## C. Tried: good

A role lowered while recording a gift; a removed person's lists (refused at once); an archived project; a new version going live while public pages are open.

## D. Read only

- [x] D1 Fixed
- [ ] D2 To be tried again before real people join; the details are with the founder
- [ ] D3 "Use another account" can fail silently, `ministry-invitation-accept.tsx:83`
- [ ] D4 After a new version, other half-filled forms on a page that refreshes can be lost; a part that fails to load replaces the page
- [x] D5 Fixed
- [ ] D6 A cancelled event answers with "Community not found."

Kept as it is: articles and social posts that were already planned still go out after their author is removed; they belong to the ministry.

Not checked: real iPhones and the installed app, live hosting headers, signed-in pages during a new version.

## How it is fixed

1. One shared clean-up for every way a session ends: button, by itself, account deleted, another person signing in (A5, A6, A7, B4, D2).
2. A save says whose page it is; the server refuses it for someone else (A4).
3. Leaving or being removed ends every staff role in the ministry's communities. The person stays an ordinary member; a community they owned goes to the ministry's owner. Their document shares end too (A3, D5).
