# HC-18 church referrals server

The feature is off by default. Local testing requires `HARVEST_CHURCH_REFERRALS=synthetic`, a loopback `harvest_test` database and the Connect test key. Production builds and runtimes refuse referral traffic. Fixtures use `@example.invalid` email addresses and the reserved NANP `555-01xx` phone range. Referrals have no email, SMS, webhook or CRM event delivery path.

## Routes

| Route | Contract |
| --- | --- |
| `GET /api/workspaces/{tenantId}/church-referrals?view=destinations` | An eligible sender sees linked, verified receiving ministries with at least one current liaison. Pass the returned `next` cursor as `after`. |
| `GET /api/workspaces/{tenantId}/church-referrals?view=inbox` or `view=outbox` | Current liaisons see incoming lifecycle metadata. Eligible senders see the sending ministry's outgoing metadata. Each row carries `counterpartName`: the sending church's name in the inbox and the receiving church's name in the outbox. Rows carry none of the person's details. Pass `next.before` and `next.id` to continue. |
| `POST /api/workspaces/{tenantId}/church-referrals` | An eligible sender provides `receivingTenant`. The response contains a 15-minute `invite`, the resolved church names, receiving tenant and versioned notice. Keep the token out of URLs. |
| `POST /api/church-referrals` | Send `{ action, input }`. `quote` takes the invite and a verified subject session. `submit` takes `{ invite, payload, consent }`. Record `agreed`, `age16OrOlder`, `version`, `locale`, both shown church names and receiving tenant, and the disclosed fields in order. With `method: "device"` the signed-in person enters their own details and gives consent. With `method: "verbal"` the staff member who created the invite submits `inPerson: true` and the consent `date` and can hand the person the separate access token. `access` and `withdraw` take `{ id, token? }` and require the device subject session or the verbal access token. |
| `GET /api/workspaces/{tenantId}/church-referrals/{referralId}` | A current liaison reads the authorized projection of a `sent` or `accepted` referral. After a decline the receiving church can no longer open it. Successful decryption is audited in the read transaction. The read also returns `counterpartName`, the sending church's name. |
| `PATCH /api/workspaces/{tenantId}/church-referrals/{referralId}` | The liaison can `accept` or `decline` with the current `version`, or report `spam`. An acceptance may include `addToCrm: true`. The sending ministry can `withdraw` a still-pending referral with its current version. |
| `GET /api/workspaces/{tenantId}/church-referrals/liaisons` and `PUT` at the same path | Receiving owners or admins list appointments or replace the list with `{ userIds }`. |
| `GET /api/workspaces/{tenantId}/church-referrals/notices` and `PATCH` at the same path | List the signed-in recipient's notices or mark one read with `{ id }`. Only in-app identifiers, actions and timestamps are returned. |
| `GET /api/platform/church-referrals` and `PATCH` at the same path | Recent Harvest staff sign-in is required. Reviewers and admins can read the ID-only spam queue. Admins can pause and resume sending with `{ action: "pause", tenant, paused }`. |

The payload uses `firstName`, one tagged `contact: { kind: "email" | "phone", value }`, and an optional `note`. For an email referral with a note, the consent fields are `["firstName","email","note"]`. For a phone referral without a note they are `["firstName","phone"]`. Reusing an invite for an identical submission returns the referral. Changing the submission requires a new invite and grant. Each church can issue 20 handoffs and send at most 20 referrals per UTC day. The synthetic implementation also caps each actor at 20 per sending church, each verified subject at five, and each destination at 20 per UTC day.

## Church names

Migration `0225_church_referral_names` adds `counterpartName` to the list rows and the liaison's detail read (founder, 10 December 2026). The value is the other church's current published public profile name. The church network and the directory show the same name. The value is null when that church has no published public name, and the screens then show "Unnamed church". The name helper takes no row locks and adds no setting. It runs only inside the referral functions, which already restore `app.church_referral` on every exit. The consent evidence keeps the names shown at consent, and the CRM source still uses the consented sending name.

## Retention and rights

Migration `0222_church_referrals` adds the referral schema, restricted-owner policies, functions and cleanup hooks. The database stops access at 2,160 hours from sending even when retention is disabled. Active-link and listing eligibility changes revoke and erase pending referral secrets in the same transaction. Subject withdrawal works after acceptance and revokes the CRM referral consent when a copy exists. The CRM keeps its own records under its rights and retention rules.

The existing retention runner sweeps referrals when both `RETENTION_JOBS_ENABLED=1` and synthetic referral settings are active. It reports aggregate results on the worker output and fails health on a stale run or overdue backlog. The referral lane uses no outbound alert hook. See the [privacy register](../decisions/hc-18-referrals-privacy.md).

## Eligibility

Senders and liaisons are owners, admins, members and collaborators with Connect manage access, checked through `access_role` for the Connect area on every use. Narrowing a collaborator's Connect access stops sending at once and ends liaison eligibility at once. The role and access change path then removes the appointment and its notices. A ministry left without an eligible liaison drops out of the destination list, and its pending referrals stay with the sending church until they are withdrawn or expire.

## Activation gates

- **Tuple-scoped owner policies.** The restricted-owner policies `referral_definer`, `referral_read` and `referral_lock` open on the single transaction-local switch `app.church_referral = 'on'`. While a referral definer runs, the owner role can therefore see referral and membership rows of every tenant. Narrowing these policies to the tenant and referral being acted on was not small: destinations, invitation, send, retention, staff review and the membership and eligibility triggers each span several tenants or all referrals. Each needs its own scoped settings, set and restored around each statement. This must be built and independently reviewed before activation. The CRM policies already use the tenant-scoped `app.church_referral_crm` setting.

