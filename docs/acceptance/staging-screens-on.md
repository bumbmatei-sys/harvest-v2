# Staging screen gates

[Plan PR 1](../plans/ministry-page-link-in-bio.md#staging-everything-on) extends the gates merged in #579. On a production Next build with HARVEST_ENV=staging, event check-in, newsletter automations, live comments, the live control room and public Docs links no longer depend on extra test flags. The server still rejects Vercel production markers. Existing production rules remain unchanged.

## API for the screens

No new endpoints or client flags. Use existing routes and permissions. The app Worker adds X-Robots-Tag noindex, nofollow to every staging response, including early returns. No DNS or provider changes.

[Gate tests](../../tests/unit/staging-screens.test.ts) exercise each screen with and without extra switches and negative production cases. Synthetic intake stays confined to local tests. Staging blocks webhook delivery and synthetic checkout even when configured. Social uses the fake provider. [Email tests](../../tests/unit/staging-email.test.ts) cover refusal outside the existing allowlist. [Worker tests](../../tests/unit/cf07-app-worker.test.ts) cover noindex even on startup failure.

No migration or seed change. The release owner can revert the code before deployment. No permission to activate external delivery or to deploy is implied.
