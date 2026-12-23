# Email: list and conversation (founder, 23 Dec 2026)

First slice of `docs/design/email-app.md`. No new kit item: Harvest-owned layout of parts already recorded for Office Mail and the phone screens (`InboxFrame`, `ChipRow`, `ChatListRow`, `Avatar`, `Button`, `EmptyState`). New components `mail-message.tsx` and `mail-body.tsx` are built from those shared parts.

- List: participants, message count, attachment and star marks, snippet, unread in bold; All, Unread and Starred chips.
- Conversation: messages stacked, older ones folded, To, Cc and From on request, quoted text folded, attachments listed.
- HTML mail is rebuilt from an allow list on the server and drawn in a sandboxed frame without scripts; remote pictures wait for "Show pictures".
- The demo mailbox is synthetic (25 conversations). Sending stays off.

## Writing (second slice)

No new kit item. `recipient-field.tsx` is built from the shared `Badge`, `Button` and `Input`; the composer uses the shared `RichTextEditor` (with a new `autoFocus` option), `PhoneDetailHeader` and `ConfirmDialog`.
