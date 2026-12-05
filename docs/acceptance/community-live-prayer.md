# Livestream prayer requests

Requests expire 90 days after submission, including requests approved for the wall. Expired rows are unavailable on reads and are removed by the existing retention worker when enabled. Account deletion removes the author's rows and their envelopes in the account deletion transaction.

Members choose named or anonymous and explicitly consent to private review. The member notice must explain that community owners, admins and moderators can see who submitted a request, including an anonymous request. Staff identity and content reads are audited before decryption. The wall requires a separate opt-in and staff approval. Anonymous wall entries include no author ID or attribution. Archiving removes an entry from both the review queue and wall.

Local testing requires the Communities feature and `HARVEST_COMMUNITY_LIVE_PRAYER=enabled`, with a synthetic 32-byte hex `LIVE_PRAYER_KEK_V1`. A second version can be configured with `LIVE_PRAYER_KEK_V2` while the older key remains available for existing records. Use synthetic requests only. Production collection is disabled, and this change does not enable the retention worker or schedule a sweep.
