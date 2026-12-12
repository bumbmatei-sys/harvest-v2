# M20 community calendar subscription

A signed-in member can create, replace or revoke a private address for their community events. A calendar client can fetch the address without a session. The account owns the credential and each event read checks the current tenant, community and entitlement. Leaving a community or being banned removes its events from subsequent responses.

The subscription uses UTC instants, stable event IDs and version numbers. A previously published cancellation keeps its ID and carries `STATUS:CANCELLED`. The output contains event titles and times. The data download includes when the subscription was issued, and deleting the account revokes its credential.

The feed carries events that ended up to 90 days ago through those starting within 12 months, at most 500, like the social feed. The app role can write the credential hash but cannot read it back; the feed resolves it only inside its definer.

Coverage uses synthetic published and draft events, an unrelated ministry, membership changes, token rotation, the window and cap, a draft community, a community paused by Harvest, a revoked or expired entitlement with an active membership, a pending membership, the export section (issue time only) and account deletion.
