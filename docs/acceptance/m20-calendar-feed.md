# M20 community calendar subscription

A signed-in member can create, replace or revoke a private address for their community events. A calendar client can fetch the address without a session. The account owns the credential and each event read checks the current tenant, community and entitlement. Leaving a community or being banned removes its events from subsequent responses.

The subscription uses UTC instants, stable event IDs and version numbers. A previously published cancellation keeps its ID and carries `STATUS:CANCELLED`. The output contains event titles and times. The data download includes when the subscription was issued, and deleting the account revokes its credential.

Coverage uses synthetic published and draft events, an unrelated ministry, membership changes and token rotation.
