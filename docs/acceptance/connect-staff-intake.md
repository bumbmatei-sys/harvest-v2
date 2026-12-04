# Staff-assisted Connect intake

A Connect manager can submit through
`POST /api/workspaces/:id/campaigns/:campaignId/connect/responses/assisted/:kind/:code`.
The source must belong to the specified campaign and ministry.

Use the same intake payload and receipt as the QR form. Wrap it in an
`intake` field and send `evidence` with `method` set to `in_person` or
`phone` and `wordingVersion` set to the form stamp for the immutable
notice read to the person. Send only the purposes the person explicitly
chose. The grant remains the person's choice. The ledger records the
method, wording version, staff identity, and server time.

Give the person the same receipt used for per-purpose withdrawal and
erasure. Pending expiry and retention use the existing intake path.
Erasure removes the assisted evidence along with the identifying data.
Deleting the recording staff member's account keeps `recordedBy` as the ministry's accountability record (founder, 3 Dec 2026).
Only reserved synthetic contact details are accepted, with
`@example.invalid` addresses. The feature uses the existing production
hard-off gate.

Campaign-issued device sessions, offline queues, and paper hand-off
guidance are outside this server slice.

Migration `0180_staff_intake` (first written as `0221_staff_intake` against main at 0154; re-chained to 0171 on 1 Dec and to 0180 on 3 Dec after main reached `0179_ai_run_streaming`). It patches `submit_connect_intake` and `guard_campaign_response_consent()` on their live definitions, so main's 0155 contact-key envelope changes are kept.

Since 0180, `submit_connect_intake` only delegates to `submit_connect_intake_scoped`, which holds the body. A later migration that patches the
intake body by text anchor must patch `submit_connect_intake_scoped` (patching the wrapper fails loudly on its anchor check), and the purpose
drift test reads the scoped function.

`wordingVersion` is the form stamp: it identifies the immutable form and notice version that was read. It is not yet a hash of the notice text
itself, because published intake forms still store a placeholder notice hash.
