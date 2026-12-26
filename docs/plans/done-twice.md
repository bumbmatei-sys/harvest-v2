# Done twice: pressing again after a lost answer

Checked on 26 December 2026 on package 13 (`30837b3e`) by a reviewer, with made-up data. "Lost answer" means the server did it, the connection dropped, and the person presses again. Pressing twice quickly is mostly safe already.

Status: open. Must be fixed before the rework goes into `main`. Tick a line with its PR.

## A. Tried: made twice after a lost answer

- [ ] A1 Recurring gift, `fundraising/giving-dialogs.tsx:488`, `server/giving-recurrences.ts:25-36`: two schedules
- [ ] A2 Recorded gift, `quick-create/quick-gift.tsx:46`: safe while the window is open; after closing, the list doesn't show the gift and it is entered again
- [ ] A3 Expense on the money screen, `money/money-sheets.tsx:56`: same
- [ ] A4 Pledge, `giving/pledges-screen.tsx:115`: same
- [ ] A5 Email, `office/mail/mail-composer.tsx:141-161`: accepted twice (demo mailbox only; must be right before real sending)
- [ ] A6 Forum post, `forum/post-composer.tsx:134-145`
- [ ] A7 Forum reply, `forum/forum-actions.tsx:173`, the notice too
- [ ] A8 Livestream comment, `communities/live/live-comments.tsx:79`: the page makes a new id on each press
- [ ] A9 Livestream prayer request, `communities/live/live-prayer-sheet.tsx:30-36`
- [ ] A10 Volunteer shift, `volunteers/shift-dialog.tsx`
- [ ] A11 Follow-up task, `quick-create/quick-task.tsx:49-60`
- [ ] A12 Person with only a name, `quick-create/quick-person.tsx:23-34`
- [ ] A13 Note on a person, `crm/activity-timeline.tsx:192-206`

## B. Tried: made more than once by pressing quickly

- [ ] B1 New document, `docs/docs-screen.tsx:133`

## C. Tried: safe, but confusing

- [ ] C1 Newsletter schedule: after a lost answer, pressing again says the email changed; it should show that it is scheduled

## D. Read only: likely the same

- [ ] D1 Quick expense and project budget expense
- [ ] D2 Team, service, organization without a web address, deal, project board task, logged activity, permission entry
- [ ] D3 Personal prayer, reminder, quick personal note; new article, form, reading plan; automatic message; social draft
- [ ] D4 Duplicate (newsletter, form, document) and "new page" in a document: a second press isn't blocked
- [ ] D5 Public form, newsletter sign-up, "Message me": after a reload or ten minutes; "Message me" also after a server error (`link-in-bio/bio-message-form.tsx:52`)
- [ ] D6 Invitation to serve: a second email once real delivery is on

## E. Read only: safe

Event answer, bank statement import and confirming its rows, gift refund and correction, event series, QR landing answer, course enrolment, chat messages, people import, publishing or scheduling a social post, ministry and community invitations (the second replaces the first).

## How it is fixed (one way for all)

1. One id per filled-in form, made when it opens and kept until the server says yes. The server answers a repeat with the same id with the first result. Gifts and chat already work this way: extend that, one shared helper and one shared place in the database, no second pattern.
2. After a lost answer the screen says that it may already be saved, in the words the gift window uses, and the list behind loads again when the window closes.
3. Buttons that make something at once (New document, New page, Duplicate) are blocked while they run and also send an id.

Not checked: background senders repeating by themselves, two people doing the same at once.
