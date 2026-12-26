# Things change while someone is working

Checked on 26 December 2026 on `ui-rework` `8d1863e6` by a reviewer, with made-up data. "Tried" means in a real browser; "read" means from the code only.

Status: open. Part A must be fixed before the rework goes into `main`. Tick a line with its PR.

## A. Tried: wrong or leaked data

- [x] A1 Someone who uploaded a file can't be removed, leave or delete the account: fixed by #1086, tried again there
- [ ] A2 A guest can download a private file by its address, `server/files/service.ts:106`, `:117`
- [ ] A3 Removed from the ministry, still Owner of its community, with moderation, `drizzle/0260_member_remove_leave.sql:25`
- [ ] A4 One person's words saved into another's profile after someone else signs in in the same browser, `hooks/use-account-profile.ts:32`, `app/api/account/profile/route.ts:14`; read: an open new note too, `notes/note-editor.tsx:54`
- [ ] A5 After deleting the account a saved book still opens offline, `components/delete-account-form.tsx:38`
- [ ] A6 The next person in the same browser sees an unfinished ad, `components/ads/ad-wizard.tsx:30`
- [ ] A7 After a session ended by itself, Back shows the people list again, `hooks/use-request.ts:31`
- [ ] A8 A document archived while someone types keeps saying "saved", `server/docs.ts:350`

## B. Tried: lost words or a confusing screen

- [ ] B1 A document put in the bin while someone types: leaving doesn't ask, the words are gone, `docs/doc-editor.tsx:194`
- [ ] B2 A course archived while someone edits: it never says "archived"
- [ ] B3 A removed person reads "Ministry access denied." and never that they were removed
- [ ] B4 A half-written chat message stays in the tab after signing out (not shown to the next person)

## C. Tried: good

A role lowered while recording a gift; a removed person's lists (refused at once); an archived project; a new version going live while public pages are open.

## D. Read only

- [ ] D1 Archived community: a running livestream still takes comments and prayer requests, `drizzle/0182:64`, `0203:47`
- [ ] D2 A set-aside reply text and starred forms stay for the next person, `lib/social/compose-return.ts:24`, `lib/form-prefs.ts:5`
- [ ] D3 "Use another account" can fail silently, `ministry-invitation-accept.tsx:83`
- [ ] D4 After a new version, other half-filled forms on a page that refreshes can be lost; a part that fails to load replaces the page
- [ ] D5 Old document shares come back when a removed person joins again
- [ ] D6 A cancelled event answers with "Community not found."

Kept as it is: articles and social posts that were already planned still go out after their author is removed; they belong to the ministry.

Not checked: real iPhones and the installed app, live hosting headers, signed-in pages during a new version.

## How it is fixed

1. One shared clean-up for every way a session ends: button, by itself, account deleted, another person signing in (A5, A6, A7, B4, D2).
2. A save says whose page it is; the server refuses it for someone else (A4).
3. Leaving or being removed ends every staff role in the ministry's communities. The person stays an ordinary member; a community they owned goes to the ministry's owner. Their document shares end too (A3, D5).
