# Quick create C: New message

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (`form()`). Stacked on Quick create B (#665).

## Delivered
- **New message** opens in place from the phone Create sheet: a person search ("To"), a message, one Send button. It is an in-app private message through the communities' own direct messages (`GET .../chat/dms/people` to search, `POST .../chat/dms` to send, with a retry-safe request id). Nothing is sent outside Harvest; the sheet says so.
- **When the row appears:** only when community chat is on and the member is an active member of a published community whose chat is on and whose direct messages are open to members (`messageCommunities`, read as the member). Otherwise the Create sheet has no New message row (the earlier row that opened the social inbox is removed). With more than one such community a Community picker appears first.
- The server decides each send; a refusal reads the same for every reason (the dialog's existing wording).

## Evidence
e2e `r5-quick-create-c` (390 px, axe light and dark, 44px): no row without a community; with a community the row opens the sheet in place, a person is found and chosen, the message is sent, and the recipient's direct-message list contains it.

## Not delivered
Opening the new conversation from the sheet (the sheet confirms and closes; the conversation is in the community's messages). No migration, no new route (reuses the two existing community routes, already in the role matrix).
