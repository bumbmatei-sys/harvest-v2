# Typed words that get lost (checked on package 13, a3e54afc)

Reading and browser check by the second code reviewer, 26 December 2026. Fixed before `main`; each fixed line is ticked here with its PR.

A. TRIED: LOST OR OVERWRITTEN WITHOUT A QUESTION
1. ARTICLE, opening Settings: blog/blog-editor.tsx, write step (~157-178) and setBody (~108). Type text, no Save, open "Settings and SEO", go back to Write: the text is gone. One more letter + Save stored only that letter.
2. ARTICLE, typing while Save runs: blog-editor.tsx:106-108 (setFields(next), setBodyDirty(false)). The newer title is put back to the old one. The newer body words stay on screen, but the save bar disappears and leaving loses them.
3. DOCS, browser/phone Back within 0.9 s of typing: docs/doc-editor.tsx, send() (~153-188). The request really sent was {"version":4}, without the text; the last words were gone. A sidebar link tried the same way did save.
4. PAGE BUILDER, two people: link-in-bio/bio-editor.tsx:322-327. The colleague saves a text; I, with the old page open, tap Unlisted, change the name, and it saves. The colleague's text was gone, no notice. READ: Unpublish (303-306) takes the new version the same way.
5. NEWSLETTER AUTOMATION: newsletter/automation-editor.tsx:73-102, no leave guard. A change followed at once by a link is lost. After a failed save the line says so, but leaving does not ask; lost too.
6. SOCIAL POST: social/composer.tsx:294-297. Write a new post, open Drafts, Duplicate another: the new post is gone and in no draft.
7. SALES PAGE drawer: catalog/sales-page-editor.tsx:69-97. Save fails (500), close the drawer: no question, the builder behind it says "Saved", the words are gone.
8. BIBLE VERSE NOTE: bible/verse-actions.tsx:48-51 and :87. Save fails: the box closes anyway; reopening is empty. (A notice does say it could not be saved.)
9. NOTE ON A PERSON: crm/activity-timeline.tsx:192-206, crm/record-phone.tsx:35-46. Type a note, tap "Consent history", come back: empty. A sidebar link does not ask either.
10. LEARNER'S LESSON NOTE: catalog/lesson-progress.tsx:45-58. Type, tap another lesson tab, come back: empty, no question.
11. MY PROFILE, two devices: hooks/use-account-profile.ts:32-54. A new bio is saved elsewhere; I change only my name in the open window: the old bio comes back.
12. FORUM POST: forum/post-composer.tsx:100-109. Tap beside the window: it closes without asking; reopening is empty.
13. SIGNED OUT WHILE WRITING: hooks/use-request.ts, useRequest (router.replace("/sign-in")). Tried in an article: Save goes straight to sign-in without a word, and the text is gone after signing in again. By READING, every editor that uses this hook has it.

B. READ ONLY, clear in the code
Overwritten when two people save (no version is sent):
- volunteer team: server/volunteer-roster.ts:192-200; shift: same file ~306-311
- private note on a join application: server/community-applications.ts:55-58
- receipt footer: server/giving-receipts.ts:24-28
- event replay text: components/communities/event-replay.tsx:38
- learner's lesson note: server/free-catalog.ts:536-539
Version check bypassed because newer data is fetched while the old text stays:
- project report after "Add file": campaigns/campaign-report.tsx:97-102
- newsletter mailing address: newsletter/sender-setup.tsx:62-73
Typing while a save runs is wiped:
- forum reply: forum/forum-actions.tsx:168-173
- fundraiser page text: fundraising/give-page-section.tsx:94-105
- receipt footer: giving/receipt-footer-form.tsx:19-26
Closed or left without a question (dialogs and side panels never ask: ui/dialog.tsx, ui/sheet.tsx:129):
- thread reply, first private message, message being edited, unsent private message on leaving Messages
- project board task, minister profile form, editing a note, log activity, reviewer note or message to an applicant, appeal, warning
- shift cancellation message: a bottom sheet, but the field is not in a form, so the sheet does not notice it
Service planner: reload or close the tab with a part open; not asked (services/service-editor.tsx:95).

C. LESS CERTAIN, from reading, not tried
- email: the whole message may go when the mailbox needs reconnecting (office/mail/mail-composer.tsx:132-155)
- Settings: closing them while the last save then fails (hooks/use-settings-autosave.ts)

D. NO LOSS FOUND BY READING in personal notes (all three cases), project wizard, form builder, QR landing, course and lesson fields, community main fields, newsletter campaign. These still have A13 where they use that hook, and I did not try them in the browser. Personal notes do not use it.

MY SUGGESTION, not more than that: four shared fixes cover much of this.
(a) on a 401, keep the page and say "sign in again" instead of leaving
(b) side panels and dialogs ask like bottom sheets do
(c) a leave guard on the forms without one
(d) an answer never replaces text typed after it was sent, and never brings a new version without the new text
Worst first: A1, A13, A2, A4, A3, A9.

NOT CHECKED: iPhone behaviour, real mailboxes, several smaller money and settings dialogs. Part B and C come from helpers' reading; I confirmed the code myself for volunteer team/shift, applications, receipt footer server, project report, mailing address and forum reply.
