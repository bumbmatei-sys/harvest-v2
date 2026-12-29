# Harvest — Complete All Remaining Private Beta Preparations

Your objective is to complete everything technically possible before Harvest's private beta, leaving only tasks that genuinely require founder involvement, external approval, payment, credentials or professional legal review.

This is not another feature development wave. This is the final launch preparation phase.

## 1. Starting Conditions

- Wait until the current work on PRs #1212, #1213 and #1214 is finished.
- Verify exact-head CI and independent review results.
- Obtain any required merge approvals before proceeding.
- Start from the latest main.
- Read PR #1165, CLAUDE.md, CONSTITUTION.md, the activation gates, and all Wave 3 and Wave 4 readiness checklists and runbooks.
- Review all existing implementations to avoid duplicating work.

## 2. Staging and Database Readiness

Complete everything possible within authorized staging access:

- Verify the actual Neon staging migration history.
- Reconcile migrations 0428–0434 and any subsequent approved migrations.
- Identify any outdated migration-script assumptions or safeguards requiring a reviewed correction.
- Prepare backup and migration rehearsal procedures.
- Perform an isolated Neon backup and restoration drill where authorized.
- Verify schema, row counts, data integrity, RLS and database roles.
- Verify staging deployment health.
- Run automated end-to-end smoke tests with synthetic accounts.
- Benchmark actual staging performance using existing performance scripts and realistic synthetic datasets.

Do not bypass migration safeguards. If staging migrations or resource creation require founder approval, prepare the exact action for approval rather than performing it without authorization.

## 3. Retention and Privacy Engineering

Review PR #1214 and the approved activation-gate documentation.

- Verify scheduled retention cleanup implementation and migration safety.
- Verify the mandatory daily restore-journal expiry requirement.
- Ensure retention jobs have monitoring, failure alerts and audit records.
- Verify that restoration does not resurrect deleted personal information.
- Prepare encrypted restore-journal backup/export configuration.
- Review CRM contact visibility, consent evidence permissions and erasure propagation.
- Verify personal data export, deletion and rights-request workflows.
- Verify audit logging, retention limits and access restrictions.
- Verify serving invitation suppression and communication preferences.
- Identify and fix genuine remaining technical privacy or security blockers.

Distinguish mandatory retention safeguards needed before real data from optional destructive operations, such as closed-ministry erasure.

Do not activate destructive jobs without explicit founder approval. Do not mark privacy requirements complete simply because documentation exists.

## 4. Production Infrastructure Preparation

Prepare and validate all production infrastructure configuration:

- Cloudflare Workers deployment.
- Neon production database, roles and connection pooling.
- Hyperdrive with the required caching configuration.
- Private R2 storage and access policies.
- Production environment variables and secret requirements.
- GitHub production deployment environment.
- Health checks, monitoring and alerting.
- Backup schedules and recovery procedures.
- Deployment rollback.
- Repository privacy and private-runner compatibility.

Inspect the infrastructure for missing resources and configuration.

Prepare scripts, configuration files and exact instructions for resources that require founder credentials, approval or payment.

Do not provision paid resources, modify DNS, expose secrets or deploy to production without explicit authorization.

## 5. Private Beta Feature Configuration

Prepare a clear, enforceable configuration for the first 5–10 ministries.

Verify that intended beta features work and that unavailable features are genuinely inaccessible through both frontend and backend.

Keep disabled unless separately approved:

- Live billing and Stripe payments.
- Live external communications and automated messaging.
- Auto-DM and managed advertising.
- Unapproved external integrations.
- Public file sharing and Look Inside until malware scanning is operational.
- Unapproved background jobs.
- Post-launch modules.

Preserve current approved pricing and allowances.

Prepare the founder's decision on the initial beta plan, without making that commercial decision yourself.

Do not introduce a new subscription tier or change pricing.

## 6. Final Automated Acceptance

Run all relevant existing tests and additional tests only where genuine coverage gaps remain.

Verify complete workflows for:

- Registration and onboarding.
- Ministry creation and team permissions.
- CRM and contact management.
- Donations and financial recording.
- Campaigns and events.
- Volunteers and service planning.
- Communities and discipleship.
- Courses and digital products.
- Newsletter and Writing.
- Personal account interactions.
- Tenant isolation.
- Mobile and desktop navigation.
- Network interruption and failure recovery.

Verify that disabled integrations cannot execute live operations.

Fix confirmed launch-blocking defects only. Add meaningful regression tests for every fix.

Do not weaken security checks, business rules or existing test coverage.

## 7. Legal and Privacy Preparation

Prepare the complete technical information needed for qualified privacy and legal review:

- Data inventory and processing purposes.
- Data flow diagrams.
- Subprocessor inventory.
- Existing Data Processing Agreements and missing approvals.
- Religious and prayer-related sensitive data handling.
- Children and minors boundaries.
- Data retention schedules.
- Financial and receipt retention.
- Data protection measures.
- Cross-border data transfers.
- Data subject rights procedures.
- Incident and breach-response procedures.
- DPIA draft.

Identify which documents and decisions require the founder or qualified professional review.

Do not invent company details, sign agreements, approve legal policies or claim regulatory compliance.

## 8. Founder Manual Acceptance

Prepare one final, prioritized manual testing checklist using the existing Wave 4 guide.

Limit founder testing to approximately 2–3 hours.

Focus on:

- Physical touch and gestures.
- Native keyboard behavior.
- Hardware Back navigation.
- Perceived responsiveness.
- Editor stability.
- Visual consistency.
- Animation quality.
- Overall product feel.

Provide exact steps, expected outcomes and pass/fail criteria.

Do not assign the founder tests that can reliably be automated.

## 9. Private Beta Operations

Finalize:

- Ministry invitation and onboarding process.
- Short onboarding guide.
- Feedback and bug-reporting channels.
- Support procedures.
- Incident response and escalation.
- Monitoring of beta usage and infrastructure costs.
- Procedures for pausing affected features if critical problems occur.
- Beta success criteria.

Keep the marketing website, affiliate dashboard and paid public launch requirements separate.

## 10. Repository Reconciliation

Update PR #1165 with verified completion status and remaining blockers.

Keep a clear distinction between:

- Implemented.
- Automatically verified.
- Manually verified.
- Awaiting activation.
- Awaiting external approval.
- Deferred.

Review the original PRs #1120 and #1123 after their replacement PRs are merged. Recommend closure only when their scope is demonstrably preserved.

Do not automatically close or merge remaining PRs without authorization.

## 11. Independent Review and CI

Use parallel workers where appropriate, with separate worktrees and non-overlapping file ownership.

Require:

- Fresh independent reviews.
- Regression tests.
- Full applicable CI.
- Exact-head verification.
- Final combined review.

Do not mark an unexecuted or skipped test as passed.

Do not stop after merely producing another audit or list of recommendations. Implement and verify every actionable launch requirement that can be completed using existing authorization and resources.

## 12. Final Deliverable — Founder Action List

When all possible engineering and operational preparation is complete, produce one concise definitive report containing only:

1. Tasks completed and verification evidence.
2. Outstanding founder approvals and decisions.
3. External credentials or resources required.
4. Qualified legal and privacy review requirements.
5. The physical-device acceptance checklist.
6. Exact steps to authorize and perform the private beta deployment.

For every remaining founder action, specify:

- Why it is necessary.
- Exactly what the founder must do.
- Estimated time required.
- Estimated cost, if known.
- Whether it blocks private beta or only paid launch.

Provide separate GO / NO-GO conclusions for internal testing, private beta with real ministries and paid public launch.

The goal is that, when you finish, there should be no remaining engineering work that you could reasonably have completed yourself.

Do not expand the product scope, activate gated services, deploy to production or launch the private beta without explicit founder approval.
