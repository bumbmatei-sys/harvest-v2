# Send for approval

Built to the founder's drawing (`docs/design/reference/missing-screens`, `screens-3.html?s=approve`). No new kit items.

| Piece | Source |
| --- | --- |
| Drawer | shared `ResponsivePanel` |
| People who can approve | shared `UserAvatar` in a soft card |
| Owner's switch "Posts need approval" | shared `SettingsList`, under the connected accounts |
| Notices | the existing notification list; a request opens the planner, where Approve and Decline are |

The drawing has no on/off screen; the switch sits with the social accounts.

"Waiting for approval" in the planner lists every waiting post whatever its date (soonest first, 20 at a time, the planner's own card); a request notice opens it with that post on top.

The drawer appears only for someone who needs another person's yes. Where a person's own yes counts, "Schedule" and "Publish now" record their request and yes and go on.
