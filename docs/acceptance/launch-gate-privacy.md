# Launch gate — privacy

Activation stays off. This checklist reconciles the [HC-02 policy pack](../decisions/hc-02-policy-pack.md) and [activation register](../decisions/hc-02-activation-gates.md) with the six [Professional V1 launch systems](../prd/professional-v1-launch-scope.md). “Built” means the cited behavior has an automated check. Scheduling, hosted settings, independent review and approval are separate prerequisites.

## CRM

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §2 purpose-specific notices per ministry and default Article 13 template | Partly built | Purpose registry, versioned notices, consent evidence and grant/withdraw rules are covered by [consent invariants](../../tests/integration/hc-dec1-consent-invariants.test.ts). No complete default Article 13 notice template or verification of each ministry's published text was established. |
| §3 and §9 restrict contact lists, consent sources and evidence | Built | [Before-real-data integration](../../tests/integration/before-real-data.test.ts) tests viewer and unrelated collaborator denial, member and CRM collaborator redaction, owner/admin evidence and direct RLS projections. The [route matrix](launch-gate-roles.md) exercises the People list and detail. |
| §3 and §7 staff rights register, restriction and verified one-person export | Built | [Rights requests integration](../../tests/integration/rights-requests.test.ts) checks owner/admin roles, deadline and refusal rules, restriction and purpose enforcement, verified scope and counts-only audit. The staff workflow still needs operational rehearsal. |
| §5 three-year closed rights-register purge, 24-month contact review flag and 12-month closed case retention | Built | [Before-real-data integration](../../tests/integration/before-real-data.test.ts) exercises the restricted rights-register worker. [Retention jobs integration](../../tests/integration/retention-jobs.test.ts) checks review flags, closed cases and run health. Deployment scheduling still requires approval. |
| §6 application encryption and the key lifecycle | Partly built | [CRM encryption integration](../../tests/integration/crm-contact-encryption.test.ts) checks envelopes, search, redaction-safe auditing, erasure, backfill and rotation against synthetic data. Hosted key custody, protected lookup-key rotation, independent review and operational rehearsal remain open. |
| §7 Download my data for account-owned CRM preferences | Built | Migration 0233 adds the caller's task and area notification preferences. Tests verify another person's settings stay private and export works under a non-superuser migration owner. The existing account deletion removes both tables for the departing account. [Deletion test](../../tests/integration/your-data-delete.test.ts) · [Export test](../../tests/integration/your-data-export.test.ts) · [migration](../../drizzle/0233_account_export_notification_preferences.sql) |

## Giving

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §§5, 7 giving records, donor rights and statutory audit retention | Partly built | [Manual giving integration](../../tests/integration/manual-giving.test.ts) covers finance roles, tenant scope, signed ledger and donor erasure. [Giving statements](../../tests/integration/giving-statements.test.ts) checks expiry of unconfirmed imports. [Retention jobs](../../tests/integration/retention-jobs.test.ts) checks ten-year gift and payment audit rules. [Download my data](../../tests/integration/your-data-export.test.ts) includes the account holder's own receipts and payment intents. Validate remaining controller-owned donor records and provider-held data before paid launch. |
| §§10, 13 provider, transfers and donor notices | Missing | Choose and verify the external-recipient payments provider, jurisdictional recordkeeping and donor rights across the provider boundary. [Ministry payment integration](../../tests/integration/ministry-payments.test.ts) exercises a synthetic provider. |

## Campaigns and Connect

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §2 separate referral and event purposes | Partly built | Church-to-church referrals record a separate express consent and propagate withdrawal to CRM, with expiry and subject export tested. The general Connect event-purpose opt-in remains open. [Referral integration](../../tests/integration/church-referrals.test.ts) · [referral policy](../decisions/hc-18-referrals-privacy.md) |
| §3 pending-response metadata and follow-up access | Built | [Pending access integration](../../tests/integration/hc-dec2-pending-access.test.ts) and its [restricted owner variant](../../tests/integration/hc-dec2-owner.test.ts) exercise owner/admin metadata-only reads. |
| §§4–5 tombstones, suppression and scheduling | Partly built | [Connect retention](../../tests/integration/hc-retention-db.test.ts) covers unverified expiry, tombstone purge and health. [Campaign metrics](../../tests/integration/connect-metrics.test.ts) covers small-group suppression. Restricted [worker role tests](../../tests/integration/worker-role-owner.test.ts) prove application/worker separation. Hosted provisioning, a daily sweep, hourly health check and verified alert delivery remain open. |
| §6 staged encryption and managed rollout | Partly built | [Key acceptance](hc-dec5-keys.md) links the local envelope, fail-closed opener and rotation tests. Hosted staging configuration, independent security review and rollout beyond staged intake remain open. |
| §8 adult notice at intake | Missing | Evidence for the forms-level adult notice and confirmation through all Connect forms was not found. The separate referral policy uses an affirmative 16+ check under its own activation gate. |

## Communities

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §§5, 7, 11 application and chat retention, account erasure, Former member display | Partly built | [Community retention](../../tests/integration/community-retention.test.ts), [chat retention](../../tests/integration/community-chat-retention.test.ts) and [account deletion](../../tests/integration/your-data-delete.test.ts) demonstrate purge rules, DM erasure and author detachment. Stored mention identifiers and host moderation display still need closure. Synthetic Live comments still hold their author ID after the account becomes a tombstone. Their export and erasure treatment remain open. |
| §8 adult confirmation | Partly built | Community join requires 18+ confirmation. The shared sign-up and under-age escalation/erasure procedure still need evidence. [Communities release gate](communities-c23-release-gate.md) |
| §10a physical postal address in outgoing community email | Missing | [Community email integration](../../tests/integration/community-email.test.ts) asserts the current templates and unsubscribe. Evidence for the sending ministry's postal address on each commercial community email was not found. |
| §10a unsubscribe within 10 business days, accessible for 30 days | Partly built | Community token and preference paths disable email in synthetic integration. The delivery-age verification and evidence for every unsubscribe path remain open. [Worker integration](../../tests/integration/community-email.test.ts) · [database integration](../../tests/integration/community-email-db.test.ts) |
| §12 prayer encryption, audited host access and retention | Partly built | [Live prayer integration](../../tests/integration/community-live-prayer.test.ts) tests separate wall opt-in, host-only audited reads, encrypted bodies, 90-day expiry and erasure of account-owned prayers. The archive path changes visibility without setting a 30-day-after-close cutoff. The wall also uses the original 90-day expiry, so the approved 180-day wall rule is still open. Subject export of encrypted Live prayer data needs a safe authorization and decryption design. |

## Courses and products

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §7 account-owned learning data and entitlements | Built | [Export](../../tests/integration/your-data-export.test.ts) and [deletion](../../tests/integration/your-data-delete.test.ts) exercise enrolments, progress, notes, reviews and access, with another learner's rows excluded. |
| §§7, 10, 13 buyer notices, commerce privacy and statutory retention | Missing | [Free catalog integration](../../tests/integration/free-catalog.test.ts) proves free access and scoped downloads. Paid checkout, remote buyer data and cross-system access/erasure need the selected provider and an approved controller/processor map. |

## Social

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §§6–7 provider-scoped access and send-time consent | Partly built | [Social inbox](../../tests/integration/social-inbox.test.ts) checks synthetic account isolation and reply authorization. [Auto-DM](../../tests/integration/social-auto-dm.test.ts) tests synthetic send-time checks. The provider-held subject access and erasure workflow and hosted credential lifecycle remain open. |
| §§5, 10, 13 third-party inbox retention and transfers | Missing | The policy pack leaves the inbox retention period open. Stored local inbox metadata and remote posts, handles and messages need retention and controller instructions that match the provider contract. The notification preference export covers the account holder's setting. [Provider activation record](../decisions/social-provider-integration-status.md) |

## Across all six systems

| Policy item | Status | Evidence and remaining work |
| --- | --- | --- |
| §3 and §9 denial logging and audit retention | Partly built | Denial logging emits a route template and reason for shared 403 handling and ingress Origin rejection. [Denial log test](../../tests/unit/api-denial-route.test.ts) · [ingress test](../../tests/integration/launch-gate-roles.test.ts). The remaining direct handlers and neutral denials need review. The [retention suite](../../tests/integration/retention-jobs.test.ts) checks 12-month audit expiry, ten-year exceptions and alert behavior in synthetic mode. |
| §§5, 10a newsletter delivery/click retention, postal address and unsubscribe | Partly built | [Newsletter sender integration](../../tests/integration/newsletter-sender.test.ts) checks the postal address at review and send. [Newsletter end-to-end integration](../../tests/integration/newsletter-nl08-end-to-end.test.ts) checks an immediate one-click unsubscribe and next-campaign suppression. [Delivery retention](../../tests/integration/newsletter-sending.test.ts) and [click tracking](../../tests/integration/newsletter-click-tracking.test.ts) exercise the local purge. Verify each unsubscribe pathway against the full timing requirement before activation. |
| §7 inventory of personal data | Partly built | [Your-data coverage](../../tests/integration/your-data-coverage.test.ts) compares all migrated base tables against the review inventory and independently checks user-linked columns. The reviewed inventory includes subject data behind contact records, guest intake, files, content and pseudonymous provider identifiers. It does not assert end-to-end export, erasure or retention for every entry. |
| §§0, 10, 13–15 DPA, transfer checks, records, DPIA and incidents | Partly built | The pack supplies a processing record and DPIA outline. Signed agreements, current vendor transfer terms, a completed and reviewed DPIA and an operational incident rehearsal remain open. |

## Your decision

Answered by the founder on 11 Dec 2026 ("Go with your suggestions"); recorded in `docs/decisions/2026-12-05-founder-decisions.md`, "Launch gate decisions". Still open: the giving/commerce provider (with the LLC), the lead supervisory authority (with company registration), the US reviews, and sign-off of the hosted retention and alert rollout before activation. Item 4 (Live erasure) is decided but not built yet. The original questions:

- Choose giving and commerce providers and approve the donor/buyer records and rights scope, including the statutory retention that applies to each launch jurisdiction.
- Approve social inbox expiry and transfer terms, and how the ministry fulfils access or erasure for data held by the social provider.
- Approve the default and ministry notice ownership, including the adult-only intake wording. Reconcile the referral-specific 16+ rule and its final notice with jurisdiction and safeguarding review.
- Confirm what remains of synthetic Live comments and stored mentions after account erasure. Confirm how a wall publication changes the prayer expiry clock under the approved 30-, 90- and 180-day rules.
- Name the breach-log owner and lead supervisory authority. Assign the US state-law, health-data and transfer reviews and sign off the DPIA and the hosted retention/alert rollout before activation.
