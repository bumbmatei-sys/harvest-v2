# Ministry details and one public address

> Addresses here name theharvestos.com. The public address is `theharvest.io/@handle` since 24 December 2026 (`docs/plans/new-domain.md`).

Use synthetic ministries only. The public address is https://theharvestos.com/@handle. DNS and the Cloudflare route `theharvestos.com/@*` to the app Worker require later founder approval. Neither is activated here. No trial or paid gate applies.

## Screen contract

- GET `/api/workspaces/{tenantId}/profile?details=1` returns version, published, details and canEditContacts. PUT the same profile resource with version and details. Use denomination from the exported denominations list including Other, description, website, serviceTimes and locations. Omit unchanged fields. Use the existing structured location format without visibility.
- Check that bio:manage can save public facts, a different ministry cannot edit them and stale versions fail. Only the owner can set email or phone using value and showOnPublicPage. Omission of the switch on a submitted contact means hidden. Verify each switch independently on the published page. Existing private fields must remain private.
- Publish and unpublish through link in bio. Verify facts follow publication and the handle stays locked. Migration 0256 fills empty draft header fields from public facts once. Check that existing edits survive and copied images stop resolving when made private.
- Verify 301 from /l/handle and its suffixes with the query preserved. Send POST directly to /@handle/click and other canonical endpoints because clients may change methods on a 301. Published creators redirect permanently from /creators/{tenantId}. Without a published handle they temporarily redirect to their existing catalog.
- /@handle/give lists eligible published funds newest first and keeps the general gift option. /@handle/events/{slug} renders listed events with RSVP. Only unmatched slugs may resolve a visible event block ID to its validated URL. Check missing or hidden records return 404.

Run the ministry-profile and link-in-bio integration suites, workspace role matrix and ministry-address unit tests. Roll back application code first and retain the additive migration and handle locks. Keep a pre-migration backup for restoring draft values if necessary.
