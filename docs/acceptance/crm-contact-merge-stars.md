# Preserve personal stars when CRM contacts merge

Migration [0196](../../drizzle/0196_crm_contact_merge_stars.sql) extends the existing contact merge transaction. Before the source is erased, each member's source star is copied to the same member on the survivor. The survivor's original star and timestamp win when a member starred both contacts. A source-only star retains its timestamp, and the existing erasure trigger clears the source.

The existing owner/admin and tenant checks, contact locks and forced star-table RLS still apply. The migration adds an insert policy for the merge function owner that requires both the session tenant and the temporary star scope to match. Application callers keep their own-row policies and receive no grant to read or write another member's stars. The copy and merge succeed or roll back together.

[Contact stars integration tests](../../tests/integration/crm-contact-stars.test.ts) cover source-only stars, duplicate stars, timestamp preservation and isolation from other users and ministries during merge.

The change adds no shared star list, automatic contact merge, notification or outbound delivery. This record authorizes no production migration or deployment.
