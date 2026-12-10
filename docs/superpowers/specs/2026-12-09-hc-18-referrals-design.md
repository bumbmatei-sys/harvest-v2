# HC-18 church-to-church referrals

The founder decisions of 5 and 10 December govern this design. The receiving ministry’s owner or admin chooses its referral liaison. The person shares their first name, exactly one contact (email or phone), and an optional note. They explicitly consent to share those details with the named church. The referral is readable for 90 days and then erased. The sending church remains responsible until the liaison accepts.

## Existing foundations

Use the canonical [verified church directory](../../acceptance/church-directory-server.md) to resolve the recipient ministry ID and its published name. Check current eligibility on the server when sending. Require an active [direct ministry link](../../acceptance/church-network-server.md) for sending and pending disclosure. A link still confers zero referral or contact access by itself.

Keep HC-18 separate from the [HC-13 follow-up case](../../prd/harvest-connect-slices.md) and [HC-14 withdrawal propagation](../../acceptance/hc-14.md). Reuse their authorization and transactional withdrawal patterns. A sending case can stay open while a referral is pending. A case, CRM record, campaign response, church link or broad workspace grant cannot authorize disclosure. Any integration with assisted intake must preserve its separate authorization and consent evidence.

## Data model and migration

- Store one row per liaison, keyed by receiving tenant and staff membership. Reference the selected workspace membership with a tenant-qualified foreign key. Record who made the assignment and when. Validate eligibility at assignment and on each use.
- Store an opaque referral ID, sending and receiving tenant IDs, a server-resolved recipient name as shown for consent, state, version, sent and expiry timestamps, and decision timestamps. Enforce different sending and receiving tenants. Derive expiry from the database’s send timestamp plus 90 days. Scope any internal source reference to the sender and keep it out of the recipient projection.
- Store the first name, one tagged contact value and optional note in a separate encrypted payload linked to the referral. Seal it with the Connect envelope pattern (`src/server/connect-intake-crypto.ts`: AES-256-GCM, a versioned envelope that records its key id, keys from the KeyProvider in `src/server/connect-key-provider.ts`, HC-DEC5), under a new key purpose for referrals and with the tenant and referral ids as the binding (AAD). Validate exactly one contact, normalize it server-side and bound all input lengths. Keep payload out of indexes, logs, audit, search and notification envelopes.
- Record explicit consent atomically with the referral. Bind evidence to the verified subject or approved assisted session, destination ID and shown name, purpose, exact field set, notice version and locale, and grant timestamp. Keep subject linkage and consent evidence within the referral erasure boundary unless an approved retention rule requires distinct storage. Bind idempotency to a sender scope, actor and request key, reject changed submissions under the same key, and expire the key with the referral.
- Implement in a future migration using the next free number at that time. Create the tables, indexes for the inbox and due erasure, constraints, FORCE RLS, command-specific grants and scoped functions together. Existing directory and network data need no referral backfill. Verify fresh install, populated restrictive-owner upgrade, rerun and Drizzle snapshot chaining. Keep production off pending privacy and activation approval.

## Roles and row-level security

The subject uses a verified authorization path to grant or withdraw consent. Sending staff need an explicit, sender-scoped permission for the operation and a verified grant for that exact payload and named recipient. Sending staff read only the referral data required by that approved permission. The recipient projection exposes the consented fields and minimal lifecycle metadata to the currently designated, active liaison. A receiving owner or admin can administer liaison assignment. Payload access requires separate authorization as the designated liaison. A directory reviewer, a linked church and its staff, or a liaison for any other tenant cannot use those roles to read a referral.

Deny base-table access to application callers. Scoped server functions verify the current actor, the referral side, membership and liaison assignment, the current state and the read deadline before returning any payload. Use referral-specific transaction-local settings for owner-role policies, save and restore every changed setting on every exit and patch `blog_scope_clear`, `account_self_reset` and `community_definer_reset` with exact-once checks. Keep definer search paths fixed and grant only the needed functions to the app and the separate erasure worker. Lock the referral and relevant authorization rows for state changes so a reassignment, withdrawal or expiry cannot race acceptance. Return an indistinguishable inaccessible response for guessed or cross-tenant IDs. Use private, uncached reads and audit successful disclosure in the same transaction.

## Consent

**Final activation copy pending founder approval.** The versioned wording and conditions are recorded below. The standalone control is unchecked by default and names both churches, the chosen contact channel, the optional note, the 90-day window and the withdrawal path.

Present the final exact disclosure before consent and store the version used. A changed destination or payload requires a fresh grant. Preserve the existing separation from pastoral follow-up, account messages and newsletter consent. Recipient staff cannot use the grant for onward sharing or an unrelated purpose.

## Lifecycle

| State | Entry and effect |
| --- | --- |
| `sent` | On verified consent and a successful send, the recipient liaison can review the referral. The sending church retains responsibility. |
| `accepted` | The current liaison accepts a still-readable, pending referral. Record the handoff and decision atomically. |
| `declined` | The current liaison declines a pending referral. The sending church retains responsibility. The receiving church can no longer open the referral (founder data-minimisation decision, 10 December 2026); the sending church keeps its own status view. |
| `expired` | A pending referral that reaches its read deadline can no longer be accepted or read. The sending church retains responsibility. |
| `withdrawn` | On verified withdrawal, stop referral disclosure immediately, including after acceptance. Record the withdrawal atomically with revocation. Record the acceptance as a historical handoff. The referral grant cannot authorize further contact after withdrawal. External follow-up obligations and controller responsibilities require approval before activation. |

Accept and decline apply only from `sent`. Deadline checks apply to every state. At 90 days, erase the referral regardless of its prior state. Show `expired` only as a lifecycle outcome before erasure or as a privacy-approved audit event. Withdrawal never extends retention or reopens a referral. Concurrent decisions and retries use version checks and idempotency. A new referral requires a new consent grant.

## Audit, erasure and abuse controls

Audit liaison assignment, replacement and removal, consent grant, send, successful payload disclosure, acceptance, decline, withdrawal, expiry and erasure. Capture time, permitted actor or system identity, action, authorized scope and result. Keep names, contact, notes and raw request data out of audit. The privacy register must approve any surviving audit identifier, tenant linkage, and retention. Use aggregate operational counters for denied or throttled requests where durable audit is unavailable.

A disabled-by-default scheduled worker erases due referrals in bounded, restartable batches. The read gate enforces the deadline even during an outage. Delete the payload, envelope, consent evidence, subject or case pointers and idempotency rows in one transaction. Clear derived copies if any are approved. Report aggregate deletion counts and alert on backlog or missed runs. Document how backup rotation and restore prevent expired records from becoming readable again. Honor verified rights requests through the approved flow and check the same deletion boundary.

Apply layered submission limits per verified subject, sending actor, sending ministry and destination. Bound queue and payload sizes, use idempotency against repeated submissions, and redact sensitive fields from throttling telemetry. Make lookups resistant to enumeration and monitor bursts, duplicate attempts and unusual liaison reads. Rate thresholds and escalation ownership require review. Keep notification payloads free of referral details. Synthetic tests use `@example.invalid` and leave outbound messaging and webhook delivery off.

## Privacy register

Record the purpose, data categories and sensitivity of the optional note, subject and recipient roles, approved consent wording and versions, lawful basis and any special-category condition, controller and processor responsibilities, recipient agreements and onward-sharing restrictions, jurisdictions and transfers, encryption and key custody, access and audit rules, rights and withdrawal handlers, safeguarding rules, retention and backup treatment, and incident ownership. Include evidence for the 90-day access cutoff and erasure process. Record the review and activation decision alongside the [HC-02 gate register](../../decisions/hc-02-activation-gates.md).

## Test list

- Allow first name plus exactly one contact, with or without a note. Reject missing or double contact, empty first name, oversized input, unchecked or mismatched consent, and changes to destination or disclosed fields.
- Resolve a published, verified directory recipient and the exact name shown for consent. Reject an ineligible or substituted destination. Prove a church link alone grants zero access.
- Verify liaison appointment by recipient owner/admin, denial for unauthorized roles, immediate loss on removal or reassignment, and no payload for a non-liaison owner/admin. Verify sender and recipient projections and cross-tenant isolation with both permitted and hostile IDs.
- Exercise all states, invalid transitions, responsibility before and during acceptance, concurrent acceptance and withdrawal, version conflicts, duplicate retries and cutoff races. Prove withdrawal blocks subsequent disclosure immediately.
- Check every read path at the 90-day boundary. Verify batching, retry, atomic hard erasure of payload and associated evidence, no early deletion, restore safety and no personal data in audit, logs or metrics.
- Exercise rate limits, no enumeration through statuses, RLS under the restricted migration owner, direct table and function denial, setting restoration on success and early exit, and zero outbound traffic. Verify migration upgrade and rerun.

## Open questions for the founder

### Answers recorded 10 December 2026

- **Liaisons.** Owners and admins can select one or more staff members. A church without an eligible liaison cannot receive referrals and is absent from the destination list.
- **Consent and age.** The person consents on their own device, or staff record verbal consent given in person with the date, staff member and wording version. Under-16s are excluded. Both paths require age confirmation.
- **Eligibility changes.** The churches need an active direct link. Ending it or removing the receiving listing's verification withdraws every open referral and erases its payload and evidence.
- **Senders and responsibility.** Owners, admins and staff with Connect follow-up access can send. Sender and liaison eligibility both use `access_role` for the Connect area, so a collaborator needs Connect manage access, and narrowing it ends eligibility at once. The sending church stays responsible until acceptance, as agreed on 5 December.
- **Wording.** “I agree that [Sending church] may share my first name, [email or phone] and my note with [Receiving church] so they can contact me.” Version the string and obtain the founder's approval of the final copy before activation.
- **Abuse.** Cap each sending church at 20 referrals per day. The receiving ministry can report spam, and Harvest staff can pause sending using staff review. Notices stay in-app.
- **CRM and retention.** On acceptance the liaison can add the person to the receiving ministry CRM, with source “Referral from [Sending church]” and the consent purpose recorded. Erase the referral payload 90 days from sending in every state.
- **Data minimisation (10 December 2026).** After a liaison declines, the receiving church can no longer open the referral. The recipient read path serves only `sent` and `accepted` referrals.

### Remaining activation decisions

Approve the final notice, legal bases and controller responsibilities through handoff and after withdrawal, the recipient agreement, safeguards for sensitive notes, jurisdiction and transfer coverage, and surviving audit linkage and retention. See the [HC-18 privacy register](../../decisions/hc-18-referrals-privacy.md).
