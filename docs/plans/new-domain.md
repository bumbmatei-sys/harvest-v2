# Moving Harvest to theharvest.io

Decision: [24 December 2026](../decisions/2026-12-24-new-domain.md). Nothing in this plan is switched on by merging it. Facts below were read on 24 December 2026.

## 1. Where things stand

| Item | State |
| --- | --- |
| Cloudflare zone `theharvest.io` | Pending: Spaceship still answers for the domain. Waiting for the nameservers `ara.ns.cloudflare.com` and `darwin.ns.cloudflare.com` |
| Records in that zone | Five Spacemail records, all DNS only: MX `mx1` and `mx2.spacemail.com`, SRV `_autodiscover._tcp`, TXT DKIM `spacemail._domainkey`, TXT SPF `v=spf1 include:spf.spacemail.com ~all`. No DMARC record and no web records |
| `theharvestos.com` | Active. Serves `staging.theharvestos.com` (app test site) and the website previews. Forwards `support@`; staging sign-in codes are sent from it |
| Production app | Does not exist. No `harvest-production` Worker; placeholders in `cloudflare/production.json` stop a deploy |
| `theharvest.app`, `theharvest.site` | Old sites on Vercel. Unaffected by this plan |
| App code | Contains no domain. Every address comes from settings through `src/lib/site-address.ts`, and a test enforces it |
| Website repository | A static preview: no address, form, contact address or `/app` redirect in it yet |

No live ministry uses an old address, so there is no customer traffic to move.

## 2. Audit

| Area | Finding | Work |
| --- | --- | --- |
| Settings | App, website, old addresses, cookie domain and contact address are one key each per environment | Production values changed with this plan; they take effect only at a production deploy |
| Sign-in | Email codes only; no outside sign-in provider. Trusted origin is the app alone | Checked again at production |
| Cookies | Belong to one host only, so other addresses cannot read them. Any `theharvest.io` address, including staging and the website, can still set a cookie for the whole domain that the app then receives | Keep host-only. The website sets no domain-wide cookie. Check forged cookies in the security review |
| Browser write check | Only the app's own address may write, checked in two places: `src/proxy.ts` for `/api`, and `verifyOrigin` in `src/server/http.ts`, shared by the `/@` actions and every signed-in route | An exception per visitor action. Never widen the shared check |
| File uploads | Storage accepts uploads from named addresses only | The production bucket gets `https://app.theharvest.io` |
| Webhooks and callbacks | `/api/integrations/webhook/*`, `/api/integrations/social/webhook/*`, `/api/integrations/ads/webhook/*`, `/api/newsletter/callback`, `/api/communities/email-feedback`, `/api/payments/stripe/connect-webhook`, mailbox and calendar connections | Registered on `app.theharvest.io` when each provider is activated, with its own approval |
| Public links | `/@handle` uses the website address; blog, communities, courses, forms and QR short links use the app address | Correct as it is |
| `/@handle` itself | Served by the app only on the app's address; any other host is refused | Section 4 |
| Email texts | Links and contact come from the settings. Replies always go to the sender address (`src/server/email.ts`) | A separate reply address, before step 9 |
| Merged migrations, dated records and design references | Name the old domain | Left as history |

**Harvest team passkeys.** A passkey is tied to its domain, so passkeys added for the second check before the move stop working on `app.theharvest.io`. Authenticator codes and recovery codes keep working. After the move each team member signs in, passes with a code and adds a new passkey; anyone with only a passkey uses a recovery code or asks an owner for a reset. Before the move, every member should have an authenticator app or their recovery codes at hand.

## 3. Order

Each step starts only when the one before it is verified. **Yes** means the founder approves that step by itself.

| # | Step | Who | Yes |
| --- | --- | --- | --- |
| 1 | Compare the five mail records with the ones live at Spaceship, and add any that are missing | Founder and orchestrator | |
| 2 | Turn off DNSSEC at Spaceship if it is on, wait 24 hours, then set the two Cloudflare nameservers | Founder | Yes |
| 3 | Check the zone is active, the mail records are unchanged and mail arrives in both directions | Founder and orchestrator | |
| 4 | Add DMARC in watch-only mode (`p=none`) for `theharvest.io` and for `mail.theharvest.io` | Orchestrator | Yes |
| 5 | Create `hello@theharvest.io` in Spacemail and test it | Founder | |
| 6 | Build public pages on the website address (section 4) and the separate reply address (section 5), reviewed and tested without touching DNS | App builder | |
| 7 | Prepare the website repository: own address, `/app` redirect, `/%40` to `/@` redirect, contact address. No design change | Website | Yes (the website is parked) |
| 8 | Once the rework is in `main`: put the staging app on `staging.theharvest.io`; the old staging address keeps working. No copy of the website: it has to be built first. Trying `/@handle` on a separate website address needs its own yes | Orchestrator | Approved 26 December 2026 for the app |
| 9 | Set up sending from `mail.theharvest.io` and send one test (section 5) | Orchestrator | Yes |
| 10 | Finish the rework, merge to `main`, fill the production values | Team | Already agreed for the merge |
| 11 | Production, closed to real people: `app.theharvest.io`, the website, then the `/@handle` route. Open it only when all three are verified | Orchestrator | Yes, per step |
| 12 | Register callbacks per provider | Orchestrator | Yes, per provider |
| 13 | Redirect the web addresses of `theharvestos.com` to the new ones. Its mail records stay | Orchestrator | Yes |
| 14 | Move the registration to Cloudflare, at least 60 days after purchase and well before renewal | Founder | Yes |

Steps 1 to 5 do not depend on the app. Step 8 needs steps 3, 6 and 10. Step 7 waits until the website is built (draft prepared in the website repository). Step 9 needs steps 3, 4 and 6. Step 11 needs steps 6 to 10 and the readiness list.

Step 8 also changes `CF07_STAGING_ORIGIN`, `CF07_STAGING_MARKETING_ORIGIN`, `CF07_STAGING_LEGACY_ORIGINS` (the old staging address joins it). Uploads go through the app itself: the staging bucket has no upload address to change (checked 26 December).

Step 11: links, Copy link, QR codes and the canonical address use the website address as soon as it is set. Nobody may publish a page in production before the route works. If the app has to open earlier, leave `CF08_PRODUCTION_MARKETING_ORIGIN` empty until the route is verified.

## 4. `theharvest.io/@handle`

The website and the public pages share an address but are two separate programs. Cloudflare sends `theharvest.io/@*` to the app and everything else to the website; routes take precedence over a custom domain on the same host.

Rules for the app change:

- On the website address the app answers only public `/@handle` pages, what those pages need to display, and their visitor actions: message, report, click count and newsletter sign-up. Sign-up uses `/api/f/{slug}` and its submit address, outside `/@`; it needs its own route or a path under `/@handle`. Everything else is refused there, including sign-in, `/api/auth` and every ministry or account page.
- The public lists under a page are part of it: `/@handle/events` and `/@handle/courses`. They are pages only, with no visitor action. `/@handle/pdfs` and the reader's file address `/@handle/pdf/…` (public PDFs only, shown inline) are part of the page too. `/@handle/live/…` only forwards: a signed-in member to the stream, everyone else to the community's public page. These words sit under a handle, so they collide with no handle or article address.
- Each of those actions accepts the website address by its own exception. The shared `verifyOrigin` and the check in `src/proxy.ts` stay as strict as they are for everything else.
- Links from these pages to forms, communities, products, files, sign-in and Follow carry the app's full address. Without a host they would open the website's "not found".
- The app's service worker (`/sw.js`) and app manifest are never registered on the website address; they would take over the website.
- Visitors are always signed out there. Follow, answering an event with an account and sign-in open on `app.theharvest.io` and return to the page there.
- Page files (scripts, styles, fonts, images) must not clash with the website's. The builder proposes one method: files served from the app's address, or a reserved path. The website keeps `/@` and that path free.
- Canonical address, sharing and QR codes use `theharvest.io/@handle`. `app.theharvest.io/@handle` keeps working. It redirects only if a signed-in visitor can still follow and answer events, with no redirect loop.
- Some apps write `@` as `%40`. Check on staging whether the route catches it; the website redirects `/%40…` to `/@…` in any case.
- Without a separate website address nothing changes.
- Tests: allowed and refused paths, refused writes from other addresses, no cookie set or read on the website address, every link and sign-up on the page, no service worker, no loop, light and dark, phone and computer.

If this proves unsafe, the fallback is a redirect from `theharvest.io/@handle` to `app.theharvest.io/@handle`. It needs the same route. Printed links keep working either way.

## 5. Email

- Never turn on Cloudflare Email Routing for `theharvest.io`: it needs the domain's MX records, which belong to Spacemail.
- Keep one SPF record on `theharvest.io`, with Spacemail in it.
- App mail is sent from a subdomain, `mail.theharvest.io`, so its records and reputation stay apart from the mailboxes. `noreply@mail.theharvest.io` has no mailbox and replies go to the sender today, so a separate reply address (`hello@theharvest.io`) is app work before the first test.
- Production is still set to the backup provider, Resend. Whichever provider is active must have `mail.theharvest.io` verified, and the backup too (`docs/runbooks/email-sending.md`).
- Add watch-only DMARC records at `_dmarc.theharvest.io` and `_dmarc.mail.theharvest.io` before setting up sending. Cloudflare creates a strict `p=reject` record on a sending domain that has none, and treats a subdomain as its own sending domain. Check both records after setup. Tighten only after Spacemail and app mail both pass.
- Newsletters and community email get their own sending identity later, under the existing email plan.
- `support@theharvestos.com` keeps forwarding, and staging keeps its sender, until the new address has been tested.

## 6. HTTPS

Cloudflare issues the certificates when an address is attached to a Worker. Set the zone to Full (strict) and Always Use HTTPS before the first web address goes live. Turn on HSTS only after all addresses have been stable, and without preload at first. Turn DNSSEC back on at Cloudflare once the zone is active and mail is verified; it goes off again before the registration transfer.

## 7. Risks

| Risk | Protection |
| --- | --- |
| Mail stops at the nameserver switch | DNSSEC off first; records compared with Spaceship before and after; test both ways; the old nameservers can be put back |
| Strict DMARC rejects our own mail | Watch-only first, on both names |
| Printed `/@handle` links do not open yet | No publishing before the route is verified |
| A signed-in session leaks to the website | Host-only cookies; no sign-in on the website address |
| Website and app files overwrite each other | Reserved paths, tested in both repositories |
| Old links die | Keep `theharvestos.com` registered while printed links or QR codes may exist |
| Testers are signed out when staging moves | Expected once; they sign in again |
| Transfer lock | No transfer within 60 days of purchase or of a change to the owner's name or email |

## 8. Going back

Before production every step can be undone alone: old nameservers, removing the new staging address, or the previous settings. After production, keep both addresses answering while going back; browsers remember permanent redirects, so do not add one in the opposite direction.
