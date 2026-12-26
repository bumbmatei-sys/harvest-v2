# Social accounts page

- One grouped list (the shared `SettingsList`, list-block2 kit code already in the repo; it now draws a row's own picture and end note outside the Settings pop-up too), the account in the shared `ResponsivePanel`. No new kit item.
- Disconnect is the list's destructive row and the shared `ConfirmDialog`; the window says how many scheduled posts use the account. No new kit item.

## Disconnect (migration 0368)

- The account is unusable at once. In the same transaction its waiting deliveries are cancelled, a scheduled direct post goes back to draft, and a composed post with no account left becomes a draft. Sent or possibly sent posts are not touched. Approvals of a changed draft are superseded.
- Removal at the provider runs in the posting worker (`social_releases`): waits of 1 minute, 10 minutes, 1 hour, 6 hours and 1 day between the six tries; after the last, an in-app notice to owners and admins. The row stays, with `gave_up_at` set.
- Connecting the same account again drops the pending removal. Test provider only; live network stays off.
