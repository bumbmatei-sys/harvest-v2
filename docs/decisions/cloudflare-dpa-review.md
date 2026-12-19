# Cloudflare data processing agreement: review notes (U01-12)

19 Dec 2026. Facts and where to find them; no legal opinion, no approval, and nothing here activates real data, sending or production. This is input for the founder's own acceptance step and for the processor register in `docs/decisions/hc-02-policy-pack.md` (section 10).

**How sure each line is.** The Cloudflare pages could not be opened from the session that wrote this (the fetch failed at DNS for `www.cloudflare.com` and `developers.cloudflare.com`). Lines marked **(verified in repo)** come from this repository. Every statement about what Cloudflare publishes or promises is marked **(not verified)** and comes with the link where it must be checked. Nothing below should be copied into a privacy notice before it has been checked against those pages.

## 1. What personal data passes through Cloudflare

All of this is Harvest's own use today; staging holds synthetic data only (`docs/setup/cloudflare-staging.md`), production is not deployed.

| Product | What Harvest uses it for | Personal data involved | Source |
| --- | --- | --- | --- |
| **Workers** | Runs the whole app (`harvest-staging`; `harvest-production` later), placed near the database (`aws:eu-central-1`) | Every request: IP address, headers, cookies (session), the email address typed at sign-in, and everything a person submits (names, messages, CRM and community content), in memory while a request is handled | verified in repo: `cloudflare/staging.json`, `docs/setup/cloudflare-staging.md`, `docs/decisions/hc-02-policy-pack.md` section 10 |
| **Workers Logs** | Switched on in the deploy config (`observability: { enabled: true }`) | Whatever the app writes to its log. The app logs fixed event names (for example `request_failed`, `email_delivery_failed` with a provider and a reason), not message content; Cloudflare's own request metadata (URL, status, timings) is also kept for the plan's retention | verified in repo: `tests/cf07/prepare-staging.ts`, `scripts/cf-prepare-production.ts`; the retention and the metadata kept are **not verified** |
| **Worker secrets** | Hold the application keys, including the key-encryption keys for contact details and sensitive answers (founder decision 27 Nov, Gate 5) | No personal data; secrets that protect it | verified in repo: `docs/decisions/hc-02-policy-pack.md` Gate 5, `docs/setup/cloudflare-production.md` |
| **R2** | Private object storage for uploaded files: bucket `harvest-production-files` (location hint Europe, no public access) and, in staging, `harvest-staging-files` and `harvest-staging-mailbox-codes` | Files people upload (documents, images, Library and CRM files; may contain personal data), file names | verified in repo: `docs/setup/cloudflare-production.md`, `docs/setup/cloudflare-staging.md`. An EU location hint alone does not make an EU jurisdiction: `docs/setup/r2-staging-credential-scope.md` says so and leaves the bucket's actual jurisdiction to be read from the dashboard |
| **Hyperdrive** | Connection pooling from the Worker to the Neon database in Frankfurt; **caching disabled** | All application data in transit between Worker and database; with caching off, query results are not meant to be stored by Hyperdrive | verified in repo: `docs/setup/cloudflare-staging.md`, `docs/setup/cloudflare-production.md`. What Hyperdrive itself retains is **not verified** (https://developers.cloudflare.com/hyperdrive/) |
| **Email (the `send_email` binding / Cloudflare Email Service)** | Optional sender for app email, restricted to one `EMAIL_FROM` address. Declared only when `CF08_PRODUCTION_EMAIL_PROVIDER` is `cloudflare`; the provider is `resend` today, and staging sends real sign-in codes through the binding only to an address on an allow-list the founder sets | Recipient address and message content (a sign-in code, notices) when it is used | verified in repo: `docs/setup/cloudflare-production.md`, `docs/runbooks/email-sending.md`. Cloudflare's handling of this mail is **not verified** (https://developers.cloudflare.com/email-routing/) |
| **Cloudflare account** | The founder's own login, billing and audit data | Account email and contact details of the founder | general; not verified |

Not through Cloudflare: the database itself (Neon, `aws-eu-central-1`), community and newsletter email (Amazon SES), sign-in email while the provider is Resend, billing (Dodo Payments).

## 2. Where Cloudflare publishes its terms **(not verified; open each page)**

| What | Page |
| --- | --- |
| Customer Data Processing Addendum (DPA) | https://www.cloudflare.com/cloudflare-customer-dpa/ |
| Sub-processor list (and how to subscribe to changes) | https://www.cloudflare.com/gdpr/subprocessors/ |
| Standard Contractual Clauses as published by Cloudflare | https://www.cloudflare.com/cloudflare-customer-scc/ |
| GDPR and data-protection overview (Trust Hub) | https://www.cloudflare.com/trust-hub/gdpr/ |
| EU-US Data Privacy Framework participants list (search "Cloudflare") | https://www.dataprivacyframework.gov/list |
| R2 data location and jurisdictions | https://developers.cloudflare.com/r2/reference/data-location/ |
| Data Localization Suite (Regional Services, Customer Metadata Boundary) | https://developers.cloudflare.com/data-localization/ |
| Hyperdrive | https://developers.cloudflare.com/hyperdrive/ |
| Workers Logs | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ |

If a link has moved, start from https://www.cloudflare.com/trust-hub/ **(not verified)**.

## 3. Transfer basis for EU/EEA, UK and US **(not verified)**

What the repository already says we expect, written before Cloudflare's pages were read: "DPA with SCCs and DPF; check R2 bucket location" (`docs/decisions/hc-02-policy-pack.md` section 10), with the note that "each must be checked against the provider's current DPA before real data". So the checks to make on the pages above are:

1. EU/EEA to US: which mechanism the DPA names (the EU Standard Contractual Clauses, the EU-US Data Privacy Framework certification, or both), and the exact clause or section.
2. UK to US: whether the DPA names the UK International Data Transfer Addendum or the IDTA, and/or the UK Extension to the Data Privacy Framework.
3. Switzerland, if any Swiss users are expected.
4. Which Cloudflare entity is the contracting party for a customer in the account's region.
5. Whether, for Workers, R2 and Hyperdrive, the data can be kept in the EU (R2 jurisdiction `eu`, Regional Services) and whether that needs a paid plan. Harvest's choices today: Worker placement `aws:eu-central-1`, R2 location hint Europe (not a jurisdiction), Hyperdrive caching off.

## 4. What the founder must accept, and where **(not verified)**

We could not confirm from Cloudflare's own pages how the DPA is accepted. Check these and record the answer here:

- Whether the DPA applies automatically to self-serve accounts through the terms accepted at sign-up, or must be signed or requested; the DPA page itself should say.
- Whether a dashboard setting (for example under the account's legal or compliance settings) shows or records acceptance. If there is one, note its exact menu path in this file.
- Whether to subscribe to the sub-processor change notice (the sub-processor page should say how), with `<founder-email>` as the address.
- A record of what was accepted: date, page address and version shown, so it can go into the processor register.

Then tell the team the date and the page version so `docs/decisions/hc-02-policy-pack.md` section 10 can be updated. **Real data stays off until that is done** (existing HC-02 rule; nothing here changes it).

## 5. Open points for a later check

- The R2 production bucket's actual jurisdiction (default versus `eu`) once it exists.
- What Workers Logs retain and for how long on the plan in use, against the app's own retention rules.
- Whether Cloudflare Email is used for real mail in production; if so, add its handling to this note.
- Cloudflare's own role (processor for customer content; controller for some account and security data): read the DPA's wording and copy it here without interpretation.
