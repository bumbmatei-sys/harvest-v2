# Quick create A: Record gift, Follow-up, Reminder

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (`form()`). These replace the "closest existing screen" stand-ins of the Create sheet (#643).

## Delivered
- The phone Create sheet opens each in place, as a bottom sheet over the current page (`QuickCreateHost`), not a navigation.
- **Record gift**: the Gifts screen's own `GeneralGiftDialog`, the same `POST /api/workspaces/:id/giving/gifts` (giving:record, Idempotency-Key). Campaigns for its picker are read from the campaigns list when the member may read it.
- **Follow-up**: a task through the existing Tasks service (`POST .../crm/tasks`, tasks:write) linked to the chosen person, with the assignee defaulting to the member. "How" (Call, Message, Meet) is the title's first words, as in the reference ("Message Daniel Grant · the outreach plan"). It is not a Connect follow-up case (those need a verified response).
- **Reminder**: a task for the member, with "No alert will be sent." because no reminder delivery exists.
- The Follow-up row now needs tasks:write (it used followup:work); Reminder is a new row after Follow-up.

## Evidence
e2e `r5-quick-create-a` (390 px, axe light and dark, 44px targets, each form saves through its service and the result is read back). Unit tests for the Create rows pass.

## Not delivered
Invite someone, Note, QR code and New message (the next PRs). No migration.
