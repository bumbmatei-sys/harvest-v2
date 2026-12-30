# Staging email connection

The staging sender implements the community mail sender and newsletter provider interfaces. It uses Web Crypto and Fetch for SigV4 signing. The transport requires `HARVEST_ENV=staging`, `EMAIL_LIVE_STAGING=1`, and an exact recipient address in `EMAIL_STAGING_ALLOWLIST`. Separate addresses with commas or whitespace. The deployment's production environment fails the check before signing or sending.

**Hard-off guards:** `LIVE_NEWSLETTER_ENABLED=false` and `SES_TENANT_MANAGEMENT_ENABLED=false` remain code literals. **Bulk newsletter sending stays OFF.** Keep Harvest's marketing subdomain (`marketing.theharvest.io`) strictly separate from tenant newsletters.

## Credentials (separated IAM)

Supply these secrets through Cloudflare Worker secrets in the staging environment (never commit values):

- **Data-plane sending (`ses:SendEmail` only):** `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `SES_REGION`, `SES_FROM_ADDRESS`, and `SES_CONFIGURATION_SET`. Use a verified sender and a staging configuration set. The region selected for this project is `us-east-1`.
- **Control-plane domain & tenant management (NO `ses:SendEmail`):** `SES_CONTROL_ACCESS_KEY_ID` and `SES_CONTROL_SECRET_ACCESS_KEY` (must differ from `SES_ACCESS_KEY_ID`). Used only when `SES_DOMAIN_API_ENABLED=1` (default off).

Automatic job dispatch remains synthetic. The transport includes the delivery tag used by the newsletter verifier and reserved for the community feedback integration in #322.

## Founder-only staging `Send test`

For the founder-only `Send test` action on staging:

1. Configure Cloudflare Worker secrets: `SES_ACCESS_KEY_ID`, `SES_SECRET_ACCESS_KEY`, `SES_REGION`, `SES_FROM_ADDRESS`, `SES_CONFIGURATION_SET`, plus `EMAIL_LIVE_STAGING=1` and `EMAIL_STAGING_ALLOWLIST` (exact allowlisted recipient addresses).
2. Restricted to the **owner role** only.
3. Rate-limited to **10 sends per hour**.
4. Only allowlisted recipients are accepted; **bulk sending stays OFF**.

## Operator CLI smoke test

Once the staging environment is configured, an operator can run the following command with one allowlisted recipient.

```sh
node --import tsx scripts/ses-staging-test.ts reader@example.invalid
```

The command submits once and exits. It prints a generic result without the address, provider response, or signing material. The newsletter adapter reports a lost response as an unknown outcome. The transport does not retry an ambiguous send.
