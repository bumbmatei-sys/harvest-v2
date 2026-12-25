# New domain, step 6: public pages on the website address, and a reply address (code only)

Plan: `docs/plans/new-domain.md` sections 4 and 5. Nothing outside the code changed: no DNS, no Cloudflare setting, no deployment, nothing sent.

## What it does when `MARKETING_ORIGIN` differs from the app address

Without a separate website address nothing changes.

- **Served on the website address:** `GET`/`HEAD` of `/@handle`, `/ministry`, `/give`, `/events`, `/courses`, `/live/{event}` (sent on to the app), `/events/{slug}` and its cover, `/photo`, `/banner`, `/gallery/{id}`, `/qr`, `/message`, `/signup/{slug}`, and `/_next/static/*`; `POST` of `/message`, `/click`, `/report` and `/signup/{slug}/submit`. Everything else there is refused without a redirect (`src/lib/website-address.ts`), in the proxy and in the Worker's host check.
- **Signed out there:** the `Cookie` and `Authorization` headers are removed before the app reads them, and the Worker removes `Set-Cookie`.
- **Writes:** a visitor action is taken only when `Origin` is the address the request was sent to. `verifyOrigin` and the `/api` check in the proxy are unchanged.
- **Links:** forms, communities, products, courses, articles, sign-in and icons carry the app address. Canonical links, share links and QR codes already used the website address.
- **No service worker** and no speed reports are registered there.
- **Sign-up** on a page goes through `/@handle/signup/{slug}`, only for a sign-up the published page shows.
- **Reply address:** `EMAIL_REPLY_TO`, apart from the sender; empty means the sender.

## Page files

Scripts, styles and fonts are served from the reserved path `/_next/static/*` on the website address. The website must keep `/@*` and `/_next/static/*` free (a website built with Next.js would need another path for its own files).

## Settings a later step needs (none is set here)

| Where | Setting |
| --- | --- |
| Staging rehearsal (step 8) | `CF07_STAGING_MARKETING_ORIGIN` = the website copy's address; `CF07_STAGING_ORIGIN`, `CF07_STAGING_LEGACY_ORIGINS` and the bucket's upload address as the plan lists |
| Production (step 11) | `CF08_PRODUCTION_MARKETING_ORIGIN` (already holds the planned address: leave it empty if the app opens before the route works) |
| Cloudflare routes | `<website>/@*` and `<website>/_next/static/*` to the app Worker |
| Replies | `CF07_STAGING_EMAIL_REPLY_TO`, `CF08_PRODUCTION_EMAIL_REPLY_TO` = the shared contact address |

## Also fixed (found by the two-host test, older than this change)

A public page whose only block is a wide one (events, articles, products, files, gallery) stretched without end on a computer screen: the block spanned two columns in a one-column grid. It spans only when there are two (`bio-view.tsx`).

## Not covered

- Answering an event needs an account, as before: the website address shows "Sign in to RSVP", which opens the app and returns to the page. There is no guest answer under `/@handle`.
- "Message me", click counts and the hosted sign-up stay as limited as before on a hosted Worker (synthetic modes only).
- The app has no sitemap and public pages set no share picture today, so there is none to move.
- `app.../@handle` keeps answering; it does not redirect.
- `%40` addresses are left to the website's redirect, to be checked on staging.

## Proof

`tests/unit/website-address.test.ts` (allow-list, host reading), `tests/unit/website-address-routing.test.ts` (proxy and Worker host check), `tests/unit/link-in-bio-signup.test.ts`, `tests/unit/email-sender.test.ts` (reply address), `tests/e2e/website-address.spec.ts` (two host names on one build: forged cookie, links, canonical, report from the website, cross-site writes, refused paths, no service worker; production build only).
