# Multi-church server foundation

Migration 0163 (0163_church_network) implements a direct link between two ministries. The parent owner requests the link, the child owner explicitly accepts it, and either owner can unlink. Requests, acceptance and unlinking record the actor and time in the link row. The endpoint only returns ministry and link IDs, status and the active local outreach campaign count. The count disappears from the first request after unlinking. Links grant no access to contacts.

| Endpoint | Caller and action |
| --- | --- |
| `GET /api/workspaces/{tenantId}/church-network` | Either owner can read pending and active links. Each link carries `counterpartName`, the other ministry's published public name, or `null` when it has none. |
| `POST /api/workspaces/{tenantId}/church-network` | Parent owner requests a link using `{ "childId": "…" }`. Refused with 409 unless the parent has a published ministry profile with a public name. |
| `PATCH /api/workspaces/{tenantId}/church-network/{linkId}` | Child owner accepts using `{ "accept": true }`. Acceptance permits the count of active, non-archived local outreach campaigns. Refused with 409 while the requesting ministry has no published public name. |
| `GET /api/workspaces/{tenantId}/church-network/{linkId}` | Parent owner reads the single count for an active, direct link. |
| `DELETE /api/workspaces/{tenantId}/church-network/{linkId}` | Either owner unlinks or cancels a pending request. |

The F2 companion PRD also describes expiring grants for shared projects. Those are deferred. Founder decisions remain on which additional metrics may be shared, who can read them, how to scope and expire project grants, and whether the network should enforce a hierarchy.

## Requester names (migration 0170, 1 Dec 2026)

Founder decision, 1 Dec: the ministry asked to link sees the requesting ministry's public name. `church_network_invitations` adds `counterpartName` from the other ministry's published profile `name` field when it is public. A ministry with no published public name can't request a link, and a pending request can't be accepted while its sender has none. The name is read inside the existing definers under a new single-purpose `app.church_network_names` flag. The flag's policies belong to the migration owner, not `harvest_app`, and the three reset helpers clear it. `tests/integration/church-network.test.ts` covers the name in both directions, both refusals, and the flag being unusable from the application.
