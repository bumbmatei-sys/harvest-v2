# HC-18 church-to-church referrals

Draft for founder review. The 5 December decisions govern this design. The receiving ministry’s owner or admin chooses its referral liaison. The person shares their first name, exactly one contact (email or phone), and an optional note. They explicitly consent to share those details with the named church. The referral is readable for 90 days and then erased. The sending church remains responsible until the liaison accepts.

## Existing foundations

Use the canonical [verified church directory](../../acceptance/church-directory-server.md) to resolve the recipient ministry ID and its published name. Check current eligibility on the server when sending. Use the existing [direct ministry links](../../acceptance/church-network-server.md) wherever an approved workflow calls for a link. A link currently shares limited aggregate information and confers zero referral or contact access. Whether HC-18 requires an active link is an open decision.

Keep HC-18 separate from the [HC-13 follow-up case](../../prd/harvest-connect-slices.md) and [HC-14 withdrawal propagation](../../acceptance/hc-14.md). Reuse their authorization and transactional withdrawal patterns. A sending case can stay open while a referral is pending. A case, CRM record, campaign response, church link or broad workspace grant cannot authorize disclosure. Any integration with assisted intake must preserve its separate authorization and consent evidence.

## Data model and migration

- Store one liaison assignment per receiving ministry, keyed by its tenant ID. Reference the selected workspace membership with a tenant-qualified foreign key. Record who made the assignment and when. Validate eligibility at assignment and on each use.
- Store an opaque referral ID, sending and receiving tenant IDs, a server-resolved recipient name as shown for consent, state, version, sent and expiry timestamps, and decision timestamps. Enforce different sending and receiving tenants. Derive expiry from the database’s send timestamp plus 90 days. Scope any internal source reference to the sender and keep it out of the recipient projection.
- Store the first name, one tagged contact value and optional note in a separate encrypted payload linked to the referral. Seal it with the Connect envelope pattern (`src/server/connect-intake-crypto.ts`: AES-256-GCM, a versioned envelope that records its key id, keys from the KeyProvider in `src/server/connect-key-provider.ts`, HC-DEC5), under a new key purpose for referrals and with the tenant and referral ids as the binding (AAD). Validate exactly one contact, normalize it server-side and bound all input lengths. Keep payload out of indexes, logs, audit, search and notification envelopes.
- Record explicit consent atomically with the referral. Bind evidence to the verified subject or approved assisted session, destination ID and shown name, purpose, exact field set, notice version and locale, and grant timestamp. Keep subject linkage and consent evidence within the referral erasure boundary unless an approved retention rule requires distinct storage. Bind idempotency to a sender scope, actor and request key, reject changed submissions under the same key, and expire the key with the referral.
- Implement in a future migration using the next free number at that time. Create the tables, indexes for the inbox and due erasure, constraints, FORCE RLS, command-specific grants and scoped functions together. Existing directory and network data need no referral backfill. Verify fresh install, populated restrictive-owner upgrade, rerun and Drizzle snapshot chaining. Keep production off pending privacy and activation approval.

## Roles and row-level security

The subject uses a verified authorization path to grant or withdraw consent. Sending staff need an explicit, sender-scoped permission for the operation and a verified grant for that exact payload and named recipient. Sending staff read only the referral data required by that approved permission. The recipient projection exposes the consented fields and minimal lifecycle metadata to the currently designated, active liaison. A receiving owner or admin can administer liaison assignment. Payload access requires separate authorization as the designated liaison. A directory reviewer, a linked church and its staff, or a liaison for any other tenant cannot use those roles to read a referral.

Deny base-table access to application callers. Scoped server functions verify the current actor, the referral side, membership and liaison assignment, the current state and the read deadline before returning any payload. Use referral-specific transaction-local settings for owner-role policies, save and restore every changed setting on every exit and patch `blog_scope_clear`, `account_self_reset` and `community_definer_reset` with exact-once checks. Keep definer search paths fixed and grant only the needed functions to the app and the separate erasure worker. Lock the referral and relevant authorization rows for state changes so a reassignment, withdrawal or expiry cannot race acceptance. Return an indistinguishable inaccessible response for guessed or cross-tenant IDs. Use private, uncached reads and audit successful disclosure in the same transaction.

## Consent

**Founder-approved copy pending.** [Unchecked, standalone consent control naming **{receiving church}**, listing **first name, chosen email or phone, and optional note**, stating the referral purpose and 90-day readability, and explaining withdrawal and how to contact the responsible parties.]

Present the final exact disclosure before consent and store the version used. A changed destination or payload requires a fresh grant. Preserve the existing separation from pastoral follow-up, account messages and newsletter consent. Recipient staff cannot use the grant for onward sharing or an unrelated purpose.

## Lifecycle

| State | Entry and effect |
| --- | --- |
| `sent` | On verified consent and a successful send, the recipient liaison can review the referral. The sending church retains responsibility. |
| `accepted` | The current liaison accepts a still-readable, pending referral. Record the handoff and decision atomically. |
| `declined` | The current liaison declines a pending referral. The sending church retains responsibility. |
| `expired` | A pending referral that reaches its read deadline can no longer be accepted or read. The sending church retains responsibility. |
| `withdrawn` | On verified withdrawal, stop referral disclosure immediately, including after acceptance. Record the withdrawal atomically with revocation. Post-acceptance responsibility and any external follow-up obligations require a founder decision. |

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

- Which roles are eligible to serve as liaison, and how should a vacant liaison role affect sending and pending referrals?
- Which verified subject and assisted paths may grant or withdraw consent? What special rules apply to minors and sensitive notes?
- Must the ministries have an active direct link? What should happen to existing referrals if a listing is unverified or a link ends?
- Which sending roles may initiate or view a referral? Which churches are controllers at each stage, and what recipient agreement is required?
- What is the approved consent wording? What may each church do after decline or withdrawal, particularly after the recipient has accepted?
- After acceptance, may the liaison copy the person's contact into the receiving ministry's own CRM or records, or does it stay only in the referral until it is erased at 90 days?
- Who owns abuse thresholds and escalations, which internal alerts are permitted, and how long can minimal audit evidence survive erasure?
