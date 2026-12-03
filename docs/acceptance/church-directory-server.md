# Church directory server

Migration 0162 (0162_church_directory). `GET /api/public/churches` searches published ministry profiles by name and public city or region. It returns up to 50 ministries with a continuation cursor. The projection includes public profile fields and public location summaries. `PUT /api/workspaces/{tenantId}/church-directory` lets the ministry owner opt in or out. Listings also require verification by a Harvest staff admin (migration 0173, below).

## Founder decisions for the next slice

- Decided 1 Dec: Harvest admins verify listings (below). Still open: what evidence they check, whether a name, email or phone change needs verifying again, and whether the directory lists churches only or every audience.
- Who appoints and removes each receiving liaison, and which role is eligible for designation? The PRD limits access to designated liaisons.
- Which contact fields may a person disclose, how long may a referral stay readable, and which ministry is the controller at each stage?
- Which verified guest flow can authorize disclosure and later revoke it?

HC-18 waits for those decisions. There is no referral intake or disclosure path in this slice. The directory fixtures use synthetic profiles and a synthetic staff admin.

## Verification by Harvest admins (migration 0173, 1 Dec 2026)

Founder decision, 1 Dec: Harvest admins verify church directory listings after checking them, as the Connect PRD's "verification badge only after an actual review process" requires. A ministry's own owners and admins can't verify themselves.

| Endpoint | Caller and action |
| --- | --- |
| `GET /api/platform/churches/queue?state=pending\|verified` | Harvest staff admin. Opted-in listings waiting for verification or already verified: ministry id, published public name, verification time and public location names and places. No private or member data. |
| `PUT /api/platform/churches/{tenantId}/verification` | Harvest staff admin, `{ "verified": true \| false }`. Verifying again keeps the first verification time. Unverifying removes the listing from the search. 404 for a ministry with no listing. |

Both routes use the Harvest staff rules: an active `platform_staff` admin (reviewers get 404, like everyone else who isn't a staff admin), a sign-in within the last 15 minutes and origin checks on writes. The database functions re-check the role and write a `platform_staff_audit` row for each queue read and each change. A single-purpose `app.church_directory_staff` flag lets the definers read and update listing rows (no insert or delete); its two policies belong to the migration owner and the three reset helpers clear it. `tests/unit/church-directory-staff-route.test.ts` covers the route wrapper: production 404 first, origin on writes, session, staff admin role (reviewers get 404), and a sign-in within 15 minutes.

The public search and these staff routes answer 404 in production (`NODE_ENV`, `VERCEL_ENV` or `HARVEST_ENV` set to production) until the founder decides the open listing rules. An owner who opts out and back in keeps an earlier verification; whether changes need re-verifying is one of those open rules.
