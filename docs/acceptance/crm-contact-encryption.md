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

## Part 2: cut-over (migration `drizzle/0187_crm_contact_encryption.sql`, renumbered at merge if main moves)

| # | Requirement | Done | Evidence |
| --- | --- | --- | --- |
| 2.1 | `contact_identifiers` keeps only `value_envelope`, `lookup_hash` and `search_hash`; `value` and `normalized_value` are dropped. The row id has no default (the app chooses it, so the envelope can be bound to it) | [x] | `drizzle/0187_crm_contact_encryption.sql`; `crm-contact-encryption.test.ts` "stores no readable email…" |
| 2.2 | The database checks each envelope's binding (`crm-identifier:<row id>:<kind>`) and refuses changes to ministry, id and kind | [x] | constraint `identifier_envelope`, trigger `crm_identifier_immutable` |
| 2.3 | One person per address in a ministry, across key versions (unique fingerprint index plus a locked cross-version check in `crm_identifier_insert`) | [x] | "keeps one person per address…" |
| 2.4 | Search: full address in any case, phone in any format, email domain, last four phone digits; names as before. Fingerprints are computed in the app, so search hands no key to the database | [x] | `src/server/crm-identifiers.ts` `identifierSearch`; "finds a person…" |
| 2.5 | Seventeen database functions that matched, inserted or read identifiers now match by fingerprint (`crm_identifier_lookup`), insert only an envelope the app sealed for that exact value (`app.crm_sealed`, `crm_identifier_insert`) and read values only from `app.crm_opened`, verified against the stored fingerprint (`crm_opened_identifiers`) | [x] | patch list in the migration; newsletter, forms, link in bio, Connect, ads, import, merge and erasure suites |
| 2.6 | Signed-in reads (CRM list and profile, Organizations, export, staff-assisted rights export, merge preview, erasure, newsletter audience and preference link, ad audiences and conversions) open values only through the audited opener; ad paths send one-way hashes after the transaction and its audit row commit | [x] | `readIdentifiers`, `installOpenedIdentifiers`; `rights-requests.test.ts` (rights export: values, `subject-access` decrypt audit row) |
| 2.7 | Worker sends (newsletter campaigns and automations) get the one address they need from `newsletter_delivery_address` / `newsletter_automation_address`, which commit an actorless counts-only audit row before releasing ciphertext | [x] | `releaseWorkerEmail`; newsletter sending suites |
| 2.8 | One-click unsubscribe needs no address: the preference link stores the suppression fingerprint when it is issued and proves the identifier row, not the address | [x] | `newsletter_preference_tokens.suppression_hash`; NL-02 suite |
| 2.9 | Existing plain rows are moved to an owner-only quarantine table at migration and sealed by `npm run crm:identifiers -- seal`; key rotation by `... rotate`, which refuses to report done while an older version remains | [x] | "sealing existing rows and rotating keys" |
| 2.10 | JS and SQL normalization and fingerprints agree | [x] | "normalizes and fingerprints exactly like the database" |
| 2.11 | Codex v22 finding 2: the invitation dispatch audit names the response whose contact was opened | [x] | `hc07-invitations.test.ts` |

| 2.12 | Values still in quarantine: erasure scrubs import rows with them and deletes them; merge scrubs with them, drops a kind the survivor already has and moves the rest; import rollback removes a value it filled; deleting a person deletes them; the seal reports (check) and drops values of a person who is gone, and refuses if it cannot see the ministry's people | [x] | "quarantines plain rows at migration…", "removes a quarantined value an import filled…" |
| 2.13 | Erasure and merge of a person with no sealed values need no CRM key (production has none) | [x] | same test, erasure and merge with the keys removed |
| 2.14 | The app role may update only an identifier's person link; envelopes and fingerprints are written only through `crm_identifier_insert` and the owner's rotation job. Inserts lock every fingerprint version of the value | [x] | migration grants; `crm_identifier_insert` |
| 2.15 | An email or phone "contains" filter that is neither a whole value (a phone with its +country code), a domain nor four digits makes the view invalid instead of matching nobody | [x] | `src/server/crm-filters.ts` |

Known limits:
- CSV import rows (`crm_import_rows`) keep the uploaded cells until the import's own retention removes them; erasure still scrubs them.
- A ciphertext's length reveals roughly the value's length.
- Values in quarantine are not shown, searched or exported until sealed (runbook, "Seal existing rows").
- A one-click unsubscribe link issued before the migration carries the old address proof and no suppression fingerprint, so it does nothing; the person can still use a newer email's link or the preference page. No real data exists yet, so no real link is affected.
- The newsletter eligibility report counts a delivery as suppressed only through the fingerprint recorded when it was attempted; deliveries never attempted, and suppressions added after a suppression-key rotation, are counted as eligible. Sending itself checks every suppression with the opened address.

## Part 2 requirements carried from the part 1 review

- The database refuses changes to a `contact_identifiers` row's ministry, id and kind (the envelope binds the row, not the ministry).
- Install `app.crm_lookup_keys` only in the transactions that need it.
- Paths with no signed-in person, or that send values out (newsletter delivery, ads uploads, key rotation), get ciphertext from a database function that commits the audit row before release. Done in part 2: newsletter workers use release functions; ads paths open through the audited opener and send only hashes after commit; key rotation is an operator job that writes its own audit row per batch.

## Still to build before real data (Gate 5)

Independent security review of the key design, the recovery rehearsal, the production activation change, and statement logging with parameters confirmed off in production.
