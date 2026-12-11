# Personal CRM contact stars

Migration [0194](../../drizzle/0194_crm_contact_stars.sql) stores one optional star per ministry member and contact, with the time it was added. Composite foreign keys tie each link to the same tenant. Membership or contact deletion cascades to the star. A contact erasure trigger clears the old and rekeyed contact IDs for every member in that ministry.

Forced RLS restricts application SELECT, INSERT and DELETE to the session user and ministry. The application role has no UPDATE privilege. CRM services still require access to the contact. Erasure uses a migration-owner policy through the tenant-scoped trigger, whose temporary flag is restored and cleared at definer entry points.

[Contact stars integration tests](../../tests/integration/crm-contact-stars.test.ts) cover idempotent star and unstar, personal list filters, cross-tenant and other-member database refusals, erasure and membership removal.

Stars remain a private preference. This migration adds no shared star lists, notifications or audit stream for toggling preferences. This record authorizes no production migration or deployment.
