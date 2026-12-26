# Email sending

> The primary domain is `theharvest.io` since 24 Dec 2026. Its mailboxes are at Spacemail and must keep working, so its sending setup differs
> from the one below: follow `docs/plans/new-domain.md`, section 5, before any step here names a production sender. The `theharvestos.com`
> records below are still live and staging sends from them.

Founder decision, 11 December 2026: sign-in codes and other transactional email are sent with **Cloudflare Email Service** (public beta) through the Workers `send_email` binding. **Resend stays as the backup**, chosen by one setting. This replaces the 26 November choice (CF-06) that sign-in mail stays on Resend. See [founder decisions](../decisions/2026-12-05-founder-decisions.md) and the [Cloudflare migration PRD](../prd/cloudflare-infrastructure-migration.md) §8.

State on 11 December 2026: the founder onboarded `theharvestos.com` in Cloudflare Email Service, so its sending records and DMARC are in place (see the DNS section). No real email has been sent, and production still sends with Resend. Newsletter and community email use Amazon SES and are not covered here.

## The setting

| Setting | Values | Default | Where |
|---|---|---|---|
| `EMAIL_PROVIDER` | `resend` or `cloudflare` | `resend` (also when unset or empty) | Worker variable. Production: `CF08_PRODUCTION_EMAIL_PROVIDER` in `cloudflare/production.json`. Staging: `CF07_STAGING_EMAIL_PROVIDER` in `cloudflare/staging.json` |
| `EMAIL_FROM` | `Name <address>` or a bare address | none; required | The one sender setting. Production: `CF08_PRODUCTION_EMAIL_FROM`; staging: `CF07_STAGING_EMAIL_FROM` (empty keeps the test fixture sender) |
| `EMAIL_REPLY_TO` | one address, optional | the sender | Where replies go, apart from the sender (a `noreply` sender has no mailbox). Production: `CF08_PRODUCTION_EMAIL_REPLY_TO`; staging: `CF07_STAGING_EMAIL_REPLY_TO`. Not a secret, and no personal mailbox: a shared contact address only |
| `SEND_EMAIL` | Workers `send_email` binding | absent while on Resend | Emitted in the generated Wrangler config only when the provider setting is `cloudflare` (or, on staging, when `CF07_STAGING_REAL_EMAIL_FROM` is set, see below), restricted with `allowed_sender_addresses` to the sender addresses in use. A deploy on Resend therefore never depends on an onboarded sending domain |
| `RESEND_API_KEY` | Worker secret | required | Always required, so the backup is ready to switch back at any time |

The planned production sender is `Harvest <noreply@mail.theharvest.io>` (proposed; needs its own approval). It is not written into the code: set it in `CF08_PRODUCTION_EMAIL_FROM` when the domain is ready.

A Worker refuses to start (`WORKER_CONFIGURATION_INVALID`, HTTP 503) when `EMAIL_PROVIDER` is anything other than the two values, when it says `cloudflare` and the binding is missing, when `EMAIL_FROM` is not a valid sender, or when `RESEND_API_KEY` is missing. Outside a Worker (the Node server and tests) only Resend is available, and `EMAIL_PROVIDER=cloudflare` is refused.

Code: `src/server/email.ts` (the provider-neutral `EmailSender` and both adapters), `src/server/email-provider.ts` (the setting and sender parsing), `src/server/worker-settings.ts` (the Worker check), `scripts/cf-prepare-production.ts` and `tests/cf07/prepare-staging.ts` (the Wrangler configs).

## What stays the same on either provider

- **Rate limits.** Sign-in codes keep the database cooldown (60 seconds) and the hourly and daily caps in `otp_cooldowns`, plus the Better Auth request limits. They run before any provider is called.
- **Failure handling.** Delivery is awaited. A failure shows the person a retryable error, releases the cooldown reservation and deletes the unsent code, on both providers.
- **Logging.** No address, code, subject or body is logged. A failed send logs only `email_delivery_failed` with the provider name and a fixed reason. Provider error text is never logged or passed on, because it can echo the recipient.
- **Idempotency.** Connect invitations pass their idempotency key to Resend. The Cloudflare binding has no idempotency key; the invitation dispatcher's lease reservation and the sign-in cooldown are what prevent duplicates there. Connect invitation delivery itself stays hard-off (`CONNECT_INVITATION_LIVE_DELIVERY = false`) on either provider.

## Bounces, suppression and feedback

- **Resend.** Resend keeps its own account-level suppression list for hard bounces and complaints. Harvest has no Resend webhook today; the signed feedback callback in the code (`src/server/community-email-feedback.ts`) is the Amazon SES one for community email, which this change does not touch.
- **Cloudflare.** Delivery results come back synchronously from the binding: an accepted message returns a message ID, and a refused one (unverified sender, suppressed or invalid recipient, limit reached) throws, which Harvest treats as a failed send as above. Cloudflare keeps its own suppression for the sending domain. No Cloudflare delivery-event callback is wired; adding one is separate work with its own signature check and review.

## DNS for theharvestos.com (added 11 December 2026)

The founder onboarded the domain in Cloudflare Email Service on 11 December 2026. Cloudflare generated these records; the values below were read through the Cloudflare API the same day. No PR changes DNS.

| Purpose | Type | Name | Value |
|---|---|---|---|
| Return path (bounces) | MX ×3 | `cf-bounce.theharvestos.com` | `route1/2/3.mx.cloudflare.net` |
| SPF | TXT | `cf-bounce.theharvestos.com` | `v=spf1 include:_spf.mx.cloudflare.net ~all` |
| DKIM | TXT | `cf-bounce._domainkey.theharvestos.com` | `v=DKIM1; h=sha256; k=rsa; p=…` (generated key) |
| DMARC | TXT | `_dmarc.theharvestos.com` | `v=DMARC1; p=reject;` (as set on 11 December; the baseline for any later change) |

Notes:
- DMARC is already strict (`p=reject`). If the switch-day test email fails alignment it is rejected, not sent to spam. If that happens, set DMARC to `p=none` temporarily, fix alignment and tighten again.
- Resend as the backup has no records on `theharvestos.com` yet. Before Resend can send from this domain, add the SPF and DKIM records Resend shows for it (merge SPF mechanisms on a shared name). Until then a rollback to Resend sends from the sender Resend is already verified for.
- Check SPF, DKIM and DMARC alignment for the sender in `EMAIL_FROM` before switching. The Cloudflare documentation at developers.cloudflare.com/email-service is the source for the record values; recheck it on the day.

## Staging: real sign-in codes for allowlisted addresses (12 December 2026)

Founder approval, 12 December 2026: on **staging only**, sign-in codes for the addresses in one Worker secret are sent for real through the Cloudflare binding, so the founder can sign in on https://staging.theharvestos.com. Nothing else changes:

| Recipient on staging | Where the code goes |
|---|---|
| Synthetic test user `<uuid>@example.invalid` | The harness mailbox, as before (no real email) |
| An address in `STAGING_REAL_EMAIL_ALLOWLIST` | Real email through the `SEND_EMAIL` binding, From `CF07_STAGING_REAL_EMAIL_FROM` |
| Anyone else | Refused ("Could not send your code"), as before |

- **Sign-in codes only.** Only `sendSignInCode` takes the staging setting; invitations, newsletters and notifications keep the configured sender (the staging mailbox) and can never use this path.
- **Production is unaffected.** The secret is ignored on every stage except `staging`, and the production config never declares the staging sender.
- **No address in the repository.** The recipient list is the Worker secret `STAGING_REAL_EMAIL_ALLOWLIST` (comma-separated, case-insensitive), set outside the repository. The sender `CF07_STAGING_REAL_EMAIL_FROM` in `cloudflare/staging.json` is the shared no-reply address on the onboarded domain; the staging generator declares `SEND_EMAIL` restricted to it (`allowed_sender_addresses`). The binding gets no destination list, because that would put the address in the committed config; the app checks the allowlist before calling the binding.
- **Logging.** A real send logs `staging_real_sign_in_email_sent` with a masked recipient (`f***@g***.com`); a refusal logs `staging_sign_in_email_refused` with no address. The code is never logged. The rate limits above apply unchanged.
- **Fails closed.** If the secret is set but incomplete (an entry that is not an address, a synthetic address, no `SEND_EMAIL` binding, or a missing or test-domain `STAGING_REAL_EMAIL_FROM`), the staging Worker refuses to start (`WORKER_CONFIGURATION_INVALID`, HTTP 503). Clear the secret to recover.

Set it, after the deploy that carries this change (the order does not matter for safety: older code ignores the secret). Run from a machine with the pinned Wrangler and a staging token; Wrangler prompts for the value, so the address never lands in shell history or the repository:

```sh
cloudflare/tooling/node_modules/.bin/wrangler secret put STAGING_REAL_EMAIL_ALLOWLIST --name harvest-staging
# at the prompt: <founder-email>   (several: <a@example.org>,<b@example.org>)
```

The same through the Cloudflare API (token with Workers Scripts Edit):

```sh
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/harvest-staging/secrets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" -H "Content-Type: application/json" \
  --data '{"name":"STAGING_REAL_EMAIL_ALLOWLIST","text":"<founder-email>","type":"secret_text"}'
```

Check: request a code for the allowlisted address on https://staging.theharvestos.com/sign-in, confirm it arrives (not in spam) from `noreply@theharvestos.com`, and that the headers pass SPF, DKIM and DMARC. Watch the Worker logs for `email_delivery_failed` with `provider: "cloudflare"`.

**Turn off / roll back:** delete the secret. Staging then behaves exactly as before (synthetic mailbox only); no deploy needed.

```sh
cloudflare/tooling/node_modules/.bin/wrangler secret delete STAGING_REAL_EMAIL_ALLOWLIST --name harvest-staging
```

## Switch to Cloudflare (switch day)

1. Confirm the DNS records are verified in the Email Service dashboard and the sender in `EMAIL_FROM` is on that domain.
2. Prerequisite for the backup: add `mail.theharvest.io` as a sending domain in Resend, add the SPF and DKIM records Resend shows (merge SPF mechanisms if they share a name with Cloudflare's), and wait until Resend reports the domain verified. Without this, a rollback to Resend would send as `noreply@mail.theharvest.io` from an unverified domain and be refused, or rejected under `p=reject`.
3. Set `CF08_PRODUCTION_EMAIL_FROM` to the planned sender, for example `Harvest <noreply@mail.theharvest.io>`.
4. Set `CF08_PRODUCTION_EMAIL_PROVIDER` to `cloudflare` in `cloudflare/production.json`, in its own reviewed PR. The generated config then carries `EMAIL_PROVIDER=cloudflare` and the `SEND_EMAIL` binding restricted to that sender.
5. Deploy through the production workflow after the founder's approval.
6. **Send one real test sign-in email** (founder decision): request a sign-in code for the founder's own mailbox on the production sign-in page, confirm it arrives, is not in spam, shows the right From and Reply-To, and passes SPF, DKIM and DMARC in the message headers. Sign in with it. No other real email is sent for the check.
7. Watch the Worker logs for `email_delivery_failed` with `provider: "cloudflare"` for the first day.

Staging can be switched first the same way with `CF07_STAGING_EMAIL_PROVIDER` and `CF07_STAGING_EMAIL_FROM`; staging preparation refuses `cloudflare` while the sender is still the test fixture.

## Roll back to Resend

1. Set `CF08_PRODUCTION_EMAIL_PROVIDER` back to `resend` (or remove it) and redeploy, or use `wrangler rollback` to the previous version. `RESEND_API_KEY` is always present. This is one setting only because switch-day step 2 verified `mail.theharvest.io` in Resend; if that step was skipped, also set `CF08_PRODUCTION_EMAIL_FROM` back to the sender Resend is already verified for, in the same deploy.
2. Keep Resend's SPF and DKIM records for `mail.theharvest.io` (added in switch-day step 2) in DNS for as long as Resend is the backup.
3. Send one test sign-in code to the founder's mailbox to confirm the backup path.

## The drawn system emails

Sign-in codes, the code for a new address, the "address changed" notice and the team invitation have a drawn version beside the plain text
(`src/server/system-email.ts`). The text always goes; if drawing fails, only the text goes. Pictures are static files under `/email/`, loaded from the
app's https address, with nothing in the address that names the person, and no tracking is added.

Codes in the provider's saved copies and logs: neither adapter can switch this off for one message from the app. Before real sending is widened,
check in the provider's dashboard what it keeps and for how long, and turn off what can be turned off.
