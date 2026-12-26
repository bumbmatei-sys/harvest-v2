# R5-4 Connect

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (Personal → Connect). Stacked on the R4 Inbox branch (#647) because it reuses and extends its Harvest adapter; retarget to `ui-rework` when #647 merges.

## Delivered
- `/account/connect` (404 when community chat is off): "Chats", chips All, Direct, Unread and Community, a round new-chat button, and rows with the time and an unread badge (or the Message / Community caption once read). A row opens the community's own private message or chat screen. Direct rows are the person's private messages; Community rows are chat channels they can read, with the unread count.
- Data: `harvestConversations(db, user, null, { channels: "all" })`, the Inbox adapter generalised to every community the person belongs to (workspace null) and optionally to read channels; each community is read through its own permissioned chat and message reads. Nothing new is stored.
- New chat uses the communities' own New message dialog (one community goes straight to it, several offer a picker first); sending opens the conversation. The server still decides each send.
- No migration, no new route.

## Evidence
e2e `r5-connect` (390 px, axe light and dark, 44px; Ruth's message and channel post appear with unread badges; chips; new chat sends and opens the conversation; a channel row opens the chat). `r4-inbox-harvest` still passes with the generalised adapter; tsc clean.

## Not delivered
The navigation entry for Connect and the "My communities" grid app (R1's shell work); the page opens at `/account/connect`. Channels carry no last-activity time, so they show no time and sort after the dated direct messages. At most ten communities are read (the existing `communityUnreadLimit`).
