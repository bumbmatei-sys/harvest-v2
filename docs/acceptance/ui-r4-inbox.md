# UI rework R4: Inbox (phone, unified menu)

Layout source: `docs/design/reference/navigation/nav-reference.html` (`inbox()`).

## Delivered
- Chips: All, Unread, one per connected network (from the sidebar's platforms), then Harvest, a link to the community chat and private messages (shown only to members who may read communities; it does not merge their messages into this list).
- The old Unassigned and Resolved chips, the channel, type, label filters and the other folders stay in the Filters sheet, opened from •••. Inbox settings is the second ••• row. No filter button beside the search.
- Heading "Primary" (or the chosen network or Unread) with "Mark all read": it marks the unread conversations on screen (up to 25 per press, the bulk route's limit) as read in Harvest only, through the existing bulk route; nothing is sent to a provider. The Harvest rows on screen are marked through the community chat's own read routes (`PUT /api/communities/:slug/chat/dms|channels/:id/read`, up to each row's latest revision).
- Rows: gradient avatar, name, time, two-line preview, channel tag (a filled badge while unread, plain text once read) and the existing assigned, done and starred markers.
- The notes search moved from the filter sheet to the header's search pill.

## Evidence
e2e `social-inbox-screens` (390 px, axe light and dark on the shared audits, 44 px targets, chips, network filter, Mark all read through the bulk route); screenshots `inbox-390-{light,dark}.png`.

## Not delivered
Mark all read acts on the conversations loaded on screen. Harvest rows are not live-polled; the other social rows are.
