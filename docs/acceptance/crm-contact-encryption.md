# CRM contact-detail encryption (HC-DEC5, Gate 5)

Policy: [policy pack §6](../decisions/hc-02-policy-pack.md#6-gate-5-protecting-contact-details-hc-dec5), approved by the founder on 27 Nov 2026 as engineering-drafted policy. Roadmap: Phase 1, "Encrypt email addresses and phone numbers with a key kept in Cloudflare secrets". Keys and rotation: [runbook](../runbooks/crm-contact-keys.md).

Delivered in two PRs. This record approves nothing and activates nothing: production keeps no CRM key (hard-off) until the security review and recovery rehearsal are done and separately approved.

## Part 1: keys, envelopes, lookup hashes and the audited opener (no migration)

| # | Requirement | Status | Evidence |
| --- | --- | --- | --- |
| 1.1 | AES-256-GCM envelope per value with a random data key wrapped by a versioned key-encryption key held in Cloudflare secrets (`CRM_CONTACT_KEK_V<n>`, versions only increase), Web Crypto only | [x] | `tests/unit/crm-contact-crypto.test.ts` |
| 1.2 | Envelope bound to its identifier row and kind (a random id chosen before sealing); a copied or tampered envelope does not open; the opener refuses rows from another ministry | [x] | same |
| 1.3 | Separate key purpose: CRM keys differ from the Connect keys; a Worker refuses a repeated key | [x] | same (worker settings) |
| 1.4 | Exact-match lookup hashes (email lowercased, phone E.164) and partial-search fingerprints (email domain, last four phone digits), HMAC-SHA-256 under a separate fingerprint key family (`CRM_LOOKUP_KEY_V<n>`), ministry-separated; during rotation every configured version is tried, current first (search decision 1 Dec) | [x] | same |
| 1.5 | Rotation re-wraps data keys without decrypting values, moves only to higher versions, and the two families rotate independently | [x] | same |
| 1.6 | One audited opener for signed-in people: a counts-only `privacy.contact_decrypt` audit row before any value is released; fails closed; refuses rows from another ministry. Caller rule: values reach nothing outside the database before the transaction (and its audit row) commits | [x] | same |
| 1.7 | Source guard: only the audited opener imports the raw opener | [x] | same |
| 1.8 | Production gets no CRM key (hard-off), inside a Worker and from a production process environment | [x] | same |
| 1.8b | A sealed envelope always passes the opener's schema (control characters, binding format refused at sealing) | [x] | same |
| 1.9 | Key hand-off only: the database can be given derived fingerprint keys (never a root or encryption key) as a transaction-local setting; the SQL consumer comes in part 2 | [x] | same |

## Part 2: cut-over (separate PR)

Every reader and writer of `contact_identifiers`, including the database functions, uses envelopes and lookup hashes; the plain-text columns are removed. Tracked in that PR's section of this record.

## Part 2 requirements carried from the part 1 review

- The database refuses changes to a `contact_identifiers` row's ministry, id and kind (the envelope binds the row, not the ministry).
- Install `app.crm_lookup_keys` only in the transactions that need it.
- Paths with no signed-in person, or that send values out (newsletter delivery, ads uploads, key rotation), get ciphertext from a database function that commits the audit row before release.

## Still to build before real data (Gate 5)

Independent security review of the key design, the recovery rehearsal, the production activation change, and statement logging with parameters confirmed off in production.
