# CRM contact-detail keys

Policy: [HC-02 policy pack §6](../decisions/hc-02-policy-pack.md#6-gate-5-protecting-contact-details-hc-dec5) (approved 27 Nov 2026). Code: `src/server/crm-contact-crypto.ts` (sealing and lookup hashes), `src/server/crm-contact-decrypt.ts` (the one audited opener).

CRM email addresses, phone numbers and social handles are sealed by the application before they are saved. Cloudflare secrets hold two key families, one 32-byte value written as 64 hexadecimal characters per version:

| Secret | Use |
| --- | --- |
| `CRM_CONTACT_KEK_V<n>` | Encryption. HKDF-SHA-256 derives the wrapping key for each value's random data key (AES-256-GCM). |
| `CRM_LOOKUP_KEY_V<n>` | Fingerprints, kept apart from the encryption keys. HKDF-SHA-256 derives HMAC-SHA-256 keys for the exact-match lookup hash and the two partial-search fingerprints. |

Versions only ever increase (V1, V2, V3 ... V9), and at most two versions of a family are configured at once; new values use the highest. Both families must be configured together, and no value may repeat another. They are also a separate key purpose from the Connect staging keys (`CONTACT_KEK_V1`, `CONTACT_KEK_V2`): a Worker refuses to start when a CRM key repeats a Connect key.

**Search (decided 1 Dec 2026).** Nothing readable is stored. Each email or phone row keeps an exact-match hash of the normalized value (email trimmed and lowercased, phone in international format as entered with spaces, brackets, dots and dashes removed; the input forms require a + and the country code) and one partial-search fingerprint: the email domain, or the last four digits of a phone number. Every hash includes the ministry id, so the same value gives unrelated hashes in two ministries. A fingerprint shows only that two rows share a domain or last four digits, never which. Without the fingerprint key nothing can be recovered; with it, every hash is open to a dictionary attack (all phone numbers in a range, email addresses from breach lists), which is why the key is kept separately, handed to the database only as a derived key in the transaction that needs it, and statement logging with parameters stays off where real data is processed. A ciphertext's length reveals roughly the value's length. Names stay searchable as before; a subdomain is its own domain.

**Production stays off.** `readWorkerSettings` passes no CRM key to a production Worker, so a production Worker cannot seal, look up or open CRM contact details. Turning it on is a separate, reviewed change after the Gate 5 activation items: the independent security review of this design and a rehearsed recovery (below).

## Create a key (staging, preview, local)

1. Generate 32 random bytes for each family, separately: `openssl rand -hex 32`. Never paste the value into chat, tickets, commits or logs.
2. Staging or preview Worker: `npx wrangler secret put CRM_CONTACT_KEK_V1` and `npx wrangler secret put CRM_LOOKUP_KEY_V1`, pasting each value at the prompt.
3. Local development and tests: put `CRM_CONTACT_KEK_V1=<value>` and `CRM_LOOKUP_KEY_V1=<other value>` in `.env.local` (never committed). The integration tests set their own throwaway key.
4. Keep a copy in the approved secret custody (two people for key administration, policy pack §6). Losing every copy of a key makes every value sealed under it unreadable.

## Rotate (every 12 months, or at once after a suspected leak)

1. Generate the next key of the family being rotated under the next version number (for example `CRM_CONTACT_KEK_V2` beside `V1`, later `V3` beside `V2`) in the application and the operator process. The two families rotate independently. New values now use the new version. Lookups try it first, then the older one, so duplicate checks and search keep working.
2. Run `HARVEST_CRM_IDENTIFIERS_ENABLED=1 npm run crm:identifiers -- rotate check`, then `... rotate run`, as the database owner (`DATABASE_URL_UNPOOLED`, the migration connection) with both versions configured. It re-wraps each data key under the newest encryption key and recomputes both fingerprints under the newest fingerprint key, writing one counts-only `privacy.contact_decrypt` row (purpose `key-rotation`) per batch. It exits non-zero while any row is still under an older version; do not continue until `rotate check` reports `remaining: 0`.
3. Rehearse a backup restore with only the new version of that family configured, then remove the older one from the application and operator process. Keep it in custody for as long as any backup still needs it.
4. Never reuse a version number: the next rotation uses the next number. Version numbers go up to 9.

## Seal existing rows (once, after the CRM encryption migration)

The CRM encryption migration (`*_crm_contact_encryption`) moves every existing plain email address, phone number and handle into `contact_identifiers_unsealed`, a table only the database owner can read, and the people concerned show no contact details until they are sealed. With both key families configured, run `HARVEST_CRM_IDENTIFIERS_ENABLED=1 npm run crm:identifiers -- seal check`, then `... seal run`, as the database owner. Each sealed row is deleted from quarantine in the same transaction. A value that cannot be sealed because another person of the ministry already holds its fingerprint (two spellings that normalize alike), or because the same person already has a sealed value of that kind, stays in quarantine and is reported as a conflict for a person to resolve; empty the table before real data. Values of a person erased or deleted since the migration are reported as `discarded` by `check` and dropped by `run`; the command refuses (`CRM_SEAL_CONTACTS_NOT_VISIBLE`) if its connection cannot see a ministry's people, so it never mistakes every value for an orphan. The command refuses to run in production until Gate 5 is approved.

While values wait in quarantine:
- Erasure scrubs import rows with them and deletes them; merge scrubs with them, drops a kind the surviving person already has and moves the rest; import rollback removes a value it filled; deleting a person deletes them.
- They are not shown, searched or exported: a data-rights export, duplicate checks and new sign-ups do not see them. A new value that duplicates one in quarantine surfaces later as a seal conflict.
- Seal as soon as the migration has run, so this window stays short.

## Recovery

- **Key missing or wrong:** sealing, lookups and opening fail closed with `CRM_CONTACT_KEY_UNAVAILABLE` or `CRM_CONTACT_KEY_CONFIGURATION_INVALID`; nothing falls back to plain text. Restore the right version from custody.
- **Suspected key leak:** rotate at once (above), then follow the breach steps in policy pack §15.
- **Rehearsal:** before real data, restore a staging backup into a scratch database, configure only the custody copy of the key, and open a sample through the audited opener. Record the date and result in the Gate 5 evidence.

## Audit

Every call that opens CRM contact details writes one `audit_logs` row, action `privacy.contact_decrypt`, with the purpose and the count only, in the same transaction and before any value is opened. If the row cannot be written, nothing is opened. Audit rows follow the 12-month audit retention (`docs/acceptance/retention-jobs.md`).
