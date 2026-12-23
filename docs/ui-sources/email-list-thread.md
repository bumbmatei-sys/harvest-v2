# Email: list and conversation (founder, 23 Dec 2026)

First slice of `docs/design/email-app.md`. No new kit item: Harvest-owned layout of parts already recorded for Office Mail and the phone screens (`InboxFrame`, `ChipRow`, `ChatListRow`, `Avatar`, `Button`, `EmptyState`). New components `mail-message.tsx` and `mail-body.tsx` are built from those shared parts.

- List: participants, message count, attachment and star marks, snippet, unread in bold; All, Unread and Starred chips.
- Conversation: messages stacked, older ones folded, To, Cc and From on request, quoted text folded, attachments listed.
- HTML mail is rebuilt from an allow list on the server and drawn in a sandboxed frame without scripts; remote pictures wait for "Show pictures".
- The demo mailbox is synthetic (25 conversations). Sending stays off.

## Writing (second slice)

No new kit item. `recipient-field.tsx` is built from the shared `Badge`, `Button` and `Input`; the composer uses the shared `RichTextEditor` (with a new `autoFocus` option), `PhoneDetailHeader` and `ConfirmDialog`.

## The approved design (23 Dec 2026)

The list, folders, conversation and write screens follow the founder-approved drawing (`docs/design/reference/email/`). No new kit item and no drawing CSS: Harvest's theme colours, `Button`, `Sheet`, `ChipRow`, `InputGroup`, `PhoneListHead`, `PhoneRoundButton`, the dock and the shared editor (new bare mode). Harvest-owned: `mail-row.tsx`, `mail-avatar.tsx` (the app's four avatar colours), `swipe-row.tsx`, `dock-action.ts` (the dock's + is the pen on the email list).

Left out until the function exists: Send later (and its folder), labels, Make a task, Add to People, signature, attachment download, the person's photo from People. A save button stays in the write screen's tool pill beside the drawing's tools.

## Phone screens (founder's layout notes, 23 Dec 2026)

Below 1024px the list, the conversation, the write screen and the message drawer are arranged to the founder's phone notes, in Harvest's own colours, type and icons. No new kit item: shared Button, InputGroup, Sheet and the shared menu sheet, button-group15 `PhoneRoundButton`, `PhoneListHead`, the CRM `RecordPicker` and the existing scroll-chrome controller. `mail-actions.tsx` is Harvest-owned. The shared menu sheet gained one option, `cards` (each `DropdownMenuGroup` is a card of 52px rows), for any other menu to use. `useVisualViewport` moved from the forum composer to `src/hooks/`.
