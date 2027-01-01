# Newsletter activation runbook

Synthetic rehearsal and review only. Production routes, transport and worker flags are hard-off (`LIVE_NEWSLETTER_ENABLED = false`, `SES_TENANT_MANAGEMENT_ENABLED = false`). All five HC-02 policies were **approved by the founder on 27 Nov 2026** as engineering-drafted policy, not legal advice ([activation register](../decisions/hc-02-activation-gates.md)); **live activation remains unapproved**. Production migrations and job schedules are pending separate approval. Keep Harvest's marketing subdomain (`marketing.theharvest.io`) strictly separate from tenant newsletters.

## Validate callbacks

1. Provision a dedicated SNS topic for the SES configuration set and require **SNS SignatureVersion 2**. The verifier accepts RSA-SHA256 version 2 and rejects other versions. Pin the exact topic ARN and regional HTTPS SNS certificate URL. Supply trusted certificate material through deployment configuration and rehearse key rollover with overlapping certificates.
2. Confirm the subscription as an operator after checking the destination and topic against the approved configuration. The notification handler accepts only signed `Notification` events. It performs no subscription confirmation or URL requests.
   - **Operator `SubscriptionConfirmation` steps:**
     1. In the AWS SNS console (or via `aws sns list-subscriptions-by-topic --topic-arn <topic-arn>`), inspect the pending HTTPS subscription and confirm the endpoint URL matches the approved callback route (`https://<origin>/api/newsletter/callback`).
     2. Do **not** enable auto-confirmation or allow the app to fetch `SubscribeURL`. Capture the `Token` and `TopicArn` through an approved operator channel (never commit them to the repository or logs).
     3. Verify the `TopicArn` matches the exact pinned ARN and the `SubscribeURL` host is `sns.<region>.amazonaws.com`.
     4. Confirm the subscription explicitly with `aws sns confirm-subscription --topic-arn <topic-arn> --token <token> --authenticate-on-unsubscribe true` (or via the AWS console confirmation screen).
     5. Verify the subscription status becomes confirmed and test a synthetic `Notification` (and `bounce@simulator.amazonses.com` / `complaint@simulator.amazonses.com` on staging only) before requesting live approval.
3. Set the SNS retry policy and verify the configured delivery attempts fit within the 24-hour signed timestamp window. Verify 503 retries on a synthetic internal failure and a single application of repeated `MessageId` values. The receipt and delivery updates are atomic. Expired receipts are removed by the bounded synthetic retention job.
4. Verify a domain with the ownership, SPF, DKIM, bounce-domain and DMARC records. Publish the suggested `v=DMARC1; p=none` at `_dmarc.<domain>` or confirm an existing stricter policy. Verify both mailboxes and exercise the reviewed delivery cutoff before obtaining any live approval. [SES evidence](../acceptance/newsletter-sending.md)

## Separated IAM policies

Control-plane and data-plane credentials **must** be separate IAM identities. `SES_CONTROL_ACCESS_KEY_ID` must differ from `SES_ACCESS_KEY_ID`.

- **Control-plane IAM user/role (`SES_CONTROL_ACCESS_KEY_ID` / `SES_CONTROL_SECRET_ACCESS_KEY`):**
  - Allowed actions: `ses:CreateEmailIdentity`, `ses:GetEmailIdentity`, `ses:PutEmailIdentityMailFromAttributes`, `ses:DeleteEmailIdentity`, `ses:CreateConfigurationSet`, `ses:CreateTenant`, `ses:GetTenant`, `ses:CreateTenantResourceAssociation`, `ses:UpdateTenant`, `ses:DeleteTenant`.
  - **NO `ses:SendEmail` permission.**
  - Used only for domain identity and tenant management when `SES_DOMAIN_API_ENABLED=1` (and tenant actions only after `SES_TENANT_MANAGEMENT_ENABLED` is explicitly flipped from `false`).
- **Data-plane IAM user/role (`SES_ACCESS_KEY_ID` / `SES_SECRET_ACCESS_KEY`):**
  - Allowed action: **`ses:SendEmail` only**.
  - When Tenant Management is enabled, scope `ses:SendEmail` with a condition on `ses:TenantName` so sending cannot cross tenant boundaries.

## AWS SES Native Tenant Management

Verified reference facts (does **not** enable tenant management; `SES_TENANT_MANAGEMENT_ENABLED` stays `false` in code until explicit founder approval):

- **GA:** August 2025.
- **Tenant-level suppression:** June 2026.
- **Default quota:** 10,000 tenants per AWS region.
- **À la carte pricing:** `$0.005/month/tenant` + `$0.005/1,000 emails`.
- **SES free tier change:** the old 3,000 emails/month SES free tier ended **July 21, 2026** for new AWS accounts and was replaced by general AWS Free Tier credits.

## Review unresolved delivery

Run the synthetic delivery worker against its dedicated worker-role login. Inspect `unknown`, `operatorReview`, `markedForReview` and `unresolvedByMinistry` in the worker health output. Each affected ministry includes `oldestUnknownAgeSeconds`, covering both unresolved states. After 48 hours, a bounded worker pass marks still-unknown attempts as `operator_review`. An operator investigates missing evidence using the delivery correlation and the approved incident process. There is no resubmission. Late signed evidence can still reconcile the attempt. The 90-day job deletes individual rows from both unresolved states and rolls up their separate counts.

## Inject and rotate suppression peppers

Supply `HARVEST_NEWSLETTER_SUPPRESSION_KEYS` from the server secret manager to the web and delivery worker runtimes. Use a JSON array of up to eight distinct, random 32-byte keys encoded as lowercase hex. The first key is active for writes. All supplied keys are used for lookups. The stored version is a SHA-256 fingerprint of the random key material. SQL computes HMAC inside the transaction that locks the canonical email address so consent, address changes and suppression use the same view. The application sends peppers as bound parameters in a transaction-local setting. Keep bind-parameter and error-parameter logging disabled on the application and worker database connections and in database proxies and tracing. Never persist the setting at the role, database or session level.

Distribute a new key as a read key to all instances before promoting it to the first position. Keep prior keys readable while any suppression row or unresolved callback-eligible attempt refers to those versions. Existing digests cannot be transformed without the address. An absent configured key ring or a stored suppression version absent from the ring blocks eligibility and sending. Check the web startup log and run `npm run newsletter:deliver:test -- check-suppression` for the worker. In each runtime, `newsletter_suppression_key_ring` must report `present` with the expected `keyVersionCount`. Missing or invalid configuration reports `missing` with a count of zero. The web app still starts. Enabled public newsletter writes return HTTP 503, and an enabled worker exits before connecting to its database. The standalone worker check needs only the injected key ring. It performs no database or provider calls.

Treat suppression digests as personal data. Contact erasure detaches delivery references. The retention job clears surviving attempt digests with individual delivery rows. Scoped unsubscribe rows can be deleted by fresh verified opt-in. Hard bounce and complaint records survive CRM erasure while their narrowly scoped block remains necessary. Exceptional deletion and a key retirement policy remain subject to founder and privacy approval. [Erasure procedure](connect-rights-requests.md#newsletter-suppression)

## Activation checklist

- [ ] Verify both runtimes report the expected suppression key version count. Rehearse a missing ring and check that the sign-in page still loads, enabled public signup confirmation and unsubscribe return HTTP 503, and the standalone worker check exits with status 1.
- [ ] On a disposable hosted Neon branch, confirm the migration owner can resolve and execute the pgcrypto extension member `hmac(bytea,bytea,text)` in its installed schema. Apply 0073 and exercise suppression via the web and worker database roles. Verify transaction-local cleanup and bind/error logging settings.
- [ ] Confirm separated IAM credentials (`SES_CONTROL_*` has no `ses:SendEmail`, `SES_*` has `ses:SendEmail` only) and verify `SES_CONTROL_ACCESS_KEY_ID !== SES_ACCESS_KEY_ID`.

## Remove the synthetic sender-setup paths before activation

`public.newsletter_verify_domain` (migration 0087) is SYNTHETIC-ONLY: it is web-callable and safe only because it accepts `*.example.test` domains alone. Before the live adapter is enabled, drop it and its route, and verify domains through the worker path (`newsletter_domain_check`). Also remove the `sender-identities/[identityId]/test-code` route and the in-memory synthetic mailbox (`synthetic-mailbox.ts`); real mailbox codes go only through the provider.
