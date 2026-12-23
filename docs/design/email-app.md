# Email app (Office > Email)

Founder, 23 December 2026: "email inbox with reply, forward, create threads as well, just like a proper email app". This extends the screens in `docs/acceptance/office-mail-screen.md`. Nothing is activated: the real adapter and every `OFFICE_*` switch stay off, no message is sent, and mail content is never stored in our database, put in a URL or logged.

## Screens

| Screen | Phone (below 1024px) | Desktop |
| --- | --- | --- |
| **List** | Full screen: search, All / Unread / Starred chips, one row per conversation (sender, subject, snippet, time, unread bold, paperclip, message count). Swipe to archive or delete. Press and hold selects several. | Folders, then the list, then the thread, inside the current frame. Checkboxes select several. |
| **Thread** | Full screen. Messages stacked; older read ones folded to one line, newest open. Sender initials, name, To and Cc on tap, time, quoted text folded, attachments with preview and Save to Files. Reply, Reply all, Forward at the bottom. | Right pane, same content; actions (archive, delete, move, unread, star) in the header. |
| **Compose** | Full screen: To / Cc / Bcc with people from People and earlier mail, subject, the shared writing toolbar, attachments from the device or Files, signature. A reply draft stays in its thread. | Same, in the right pane. |
| **Search** | The search field over the list; the mailbox does the searching. | Same. |
| **Folders** | Bottom sheet: mailbox switcher, Inbox, Sent, Drafts, Archive, Trash, Spam, labels. | The left pane (the shell's contextual sidebar). |

From a message a person can link it to a person, a project or a task.

## Rules

- **Message HTML** is cleaned on the server (an allow list: no scripts, forms, frames, event handlers or `javascript:` links) and drawn in a sandboxed frame without scripts. Remote pictures are blocked until **Show pictures**, for that message only.
- **Sending** works only against the in-memory demo mailbox, under `next dev` and in tests. In every production build, staging included, Send stays visible and says it is not available yet.
- **Undo send and Send later** use the provider's scheduled send: the message is scheduled a few seconds (or later) ahead and Undo cancels it. It is never held in Harvest.
- **Read and star** are the mailbox's own flags, so other mail apps agree. Harvest keeps only the person, project and task links.

## Provider support

Documented by the provider: list and search (unread, starred and attachment filters), read thread and message, reply, reply all, forward, new message with Cc, Bcc and attachments, drafts, labels, move between Inbox, Archive, Trash and Spam, read and star flags, scheduled send with cancel, signatures, attachment download.

**Not available, so not offered:** snooze; recall of a sent message (Undo only cancels before the scheduled time); mute; pin; permanent delete (delete moves to Trash); several labels on one conversation at once (moving to a folder drops the others); search combined with filters on Outlook (the page says when results may be incomplete). Outlook search uses its own syntax.

## Order of work

1. List and thread: demo mailbox (about 25 conversations), richer rows, stacked thread, safe HTML, attachments shown.
2. Reply, reply all, forward, new message, drafts in thread, send against the demo, undo.
3. Folders, labels, archive, delete, move, select several, swipe, shortcuts, several mailboxes.
4. Links to project and task, attachments to and from Files, signature and send later.

No new kit item: the existing inbox frame, chips, rows, sheets, editor and buttons. A migration (0323) is needed only if a signature or the new links need storing.

## Before a real mailbox is switched on

Found in review of the demo build; each must be fixed and tested before the real adapter may send.

- `updateDraft` must always send the Cc and Bcc lists, also when empty. Otherwise a removed person can stay on the draft and receive the message.
- A reply draft must keep its link to the conversation (the real adapter does not pass `mode` and `messageRef` on).
- A connection lost during Send can lead to the message being sent twice: a new review gives a new idempotency key. One key must follow the message.
- Reply must honour Reply-To.
- Reply all must leave out the mailbox's own address, which needs the provider to give it.

## Hand-over (23 Dec 2026): what is left, and where

**Built, in review:** #896 (list and conversation), #904 (reply, reply all, forward, new mail, undo), #913 (the founder-approved look, archive and trash with undo, With files, person match). Stacked in that order; `docs/design/reference/email/` on `claude/drawings-179802410014543` is the drawing to follow. Work continues on `claude/email-actions`, on top of #913. Nothing on screen may do nothing: an action is added when its function works.

**Left, in this order** (none started):

| What | Where | Notes |
| --- | --- | --- |
| Signature | `mail-composer.tsx`; port and fake under `src/server/office-provider/` | The provider has signatures. Storing our own needs a migration (ask the orchestrator for the number). Shown above the quoted text. |
| Download attachment | `mail-message.tsx` (file cards); a new office action | The fake keeps file names and sizes only, so it needs demo content. The drawing shows a download icon. Then preview and Save to Files. |
| Add to People | `mail-thread.tsx` (`PersonMatch` is where the chip is) | POST to the contacts route with the sender's name and address; follow the CRM's consent rules, record no consent. |
| Make a task | `mail-thread.tsx` chips; `src/components/crm/tasks/task-dialog.tsx` | The task form needs `initial` title and body and a custom trigger; the mail page must pass members and the user id (only with `tasks:write`). Prefill the subject and a link `…/mail?thread=<ref>`, never the message text. The subject is then stored in the task, by the person's choice: say so to the senior reviewer. |
| Send later | composer (clock in the tool pill), folders (a "Send later" folder with its count) | `sendAt` already works in the fake with `cancelSend`; a list of waiting messages is missing. |
| Labels, move to spam, select several, keyboard shortcuts, several mailboxes | list, folders sheet, side list | `updateThread` already takes `folderRef` (inbox, archive, trash, spam). The provider allows one folder or label per conversation. |
| Photos from People | `mail-avatar.tsx` | Only where the CRM has a photo. |
| Official Outlook mark | `src/components/office/provider-logo.tsx` | The Gmail mark is the Simple Icons outline; Simple Icons has no Outlook mark, so ours is a simplified drawing. |

The demo mailbox sends only under `next dev` and in tests. Run the mail e2e on both: `office-mail-screen` adapts to the server it runs on. Before a real mailbox: the list above under "Before a real mailbox is switched on".
