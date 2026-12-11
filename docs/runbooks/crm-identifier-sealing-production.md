# Production apply checklist for CRM identifier sealing (0187)

This is a planning record. Migration, sealing and Gate 5 activation require separate founder approval for the environment and exact release. Production application keys and the operator CLI are currently hard-disabled. A reviewed production-capable release and approved migration job are prerequisites.

## Before the maintenance window

- [ ] Complete the independent security review and rehearse restore, migration, sealing and audited reads on an approved staging copy. Follow the [Gate 5 acceptance record](../acceptance/crm-contact-encryption.md) and the [production migrations procedure](../setup/production-migrations.md).
- [ ] Pin the approved app and migrator revisions. Check the database identity, current migration journal and complete set of pending migrations. The runner applies all pending entries on the pinned revision in order. Rehearse that same sequence, including [0187](../../drizzle/0187_crm_contact_encryption.sql).
- [ ] Make independent 32-byte keys available in approved custody for both families, encoded as 64 hexadecimal characters. Provision `CRM_CONTACT_KEK_V1` for envelope wrapping and `CRM_LOOKUP_KEY_V1` for lookup fingerprints in the approved application and sealing operator, or the approved versions if already provisioned. Keep any earlier versions needed to read existing data or recover backups. Never reuse Connect encryption keys. Confirm parameter and statement logging are disabled for identifier-bearing sessions. See [key custody and recovery](crm-contact-keys.md).
- [ ] Verify the operator uses the target's migration-owner connection through `DATABASE_URL_UNPOOLED`, and the app uses its restricted runtime role. The sealing job must be approved for the production environment explicitly. Preserve the environment guards.

## Apply, seal and verify

1. Quiesce application writes and identifier-consuming jobs, including imports and outbound workers. Record the migration journal, counts and timestamp without any identifier values. Create and verify a Neon restore point before changing the schema.
2. Apply the approved journal as the migration owner. Migration 0187 moves plaintext rows to owner-only `contact_identifiers_unsealed` and drops the plaintext columns. Keep traffic paused while quarantine is being sealed.
3. Run the production-approved equivalent of `crm:identifiers -- seal check` to record starting counts, then `seal run` in the approved operator environment. The current CLI is for rehearsal only. Resolve fingerprint collisions and invalid identifiers under CRM policy and rerun; the job reports remaining conflicts by count and does not silently delete them.
4. Repeat `seal check` and require a successful exit with `remaining: 0`. Independently verify as migration owner using a count-only query.

   ```sql
   SELECT count(*) AS remaining FROM public.contact_identifiers_unsealed;
   ```

5. With the approved app and runtime role, verify tenant-scoped reads, exact-match search and counts-only decrypt audit records. Confirm the runtime cannot read quarantine and that no identifier value appears in logs. Reopen application traffic only after these checks and the release approval. Outbound activation remains a separate gate.

## Rollback

- Keep writes and background jobs paused. If the migration failed, inspect whether its transaction rolled back and compare the applied journal before retrying.
- Before reopening writes, recover by restoring the pre-0187 Neon restore point to a verified branch and reconnecting the matching pre-0187 app release. Check health, journal and access controls before restoring traffic. Switching application code alone leaves it incompatible with the post-0187 schema.
- After writes resume, a pre-0187 restore would lose later writes. Preserve a recovery copy of the current database, account for the data gap and get the founder's recovery decision before restoring. Do not attempt to rebuild plaintext columns from encrypted rows in place. Keep the restore point and relevant key versions in approved custody according to the recovery plan.
