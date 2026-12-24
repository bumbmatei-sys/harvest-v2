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
| Cookies | Belong to one host only | Keep. The website must never receive the app's sign-in cookie |
| Browser write check | Only the app's own address may write | Must also accept the website address, for the visitor actions on `/@handle` only |
| File uploads | Storage accepts uploads from named addresses only | The production bucket gets `https://app.theharvest.io` |
| Webhooks and callbacks | `/api/integrations/webhook/*`, `/api/integrations/social/webhook/*`, `/api/integrations/ads/webhook/*`, `/api/newsletter/callback`, `/api/communities/email-feedback`, `/api/payments/stripe/connect-webhook`, mailbox and calendar connections | Registered on `app.theharvest.io` when each provider is activated, with its own approval |
| Public links | `/@handle` uses the website address; blog, communities, courses, forms and QR short links use the app address | Correct as it is |
| `/@handle` itself | Served by the app only on the app's address; any other host is refused | Section 4 |
| Email texts | Links and contact come from the settings | None |
| Merged migrations, dated records and design references | Name the old domain | Left as history |

## 3. Order

Each step starts only when the one before it is verified. **Yes** means the founder approves that step by itself.

| # | Step | Who | Yes |
| --- | --- | --- | --- |
| 1 | Turn off DNSSEC at Spaceship if it is on, wait 24 hours, then set the two Cloudflare nameservers | Founder | Yes |
| 2 | Check the zone is active, the five mail records are unchanged and mail arrives in both directions | Founder and orchestrator | |
| 3 | Add DMARC in watch-only mode (`p=none`) | Orchestrator | Yes |
| 4 | Create `hello@theharvest.io` in Spacemail and test it | Founder | |
| 5 | Build public pages on the website address (section 4), reviewed and tested without touching DNS | App builder | |
| 6 | Prepare the website repository: own address, `/app` redirect, contact address. No design change | Website | Yes (the website is parked) |
| 7 | Add `staging.theharvest.io` to the test app beside the old address; the old one redirects | Orchestrator | Yes |
| 8 | Set up sending from `mail.theharvest.io` and send one test (section 5) | Orchestrator | Yes |
| 9 | Finish the rework, merge to `main`, fill the production values | Team | Already agreed for the merge |
| 10 | Production: `app.theharvest.io`, then the website, then `/@handle` | Orchestrator | Yes, per step |
| 11 | Register callbacks per provider | Orchestrator | Yes, per provider |
| 12 | Redirect `theharvestos.com` to the new addresses | Orchestrator | Yes |
| 13 | Move the registration to Cloudflare, at least 60 days after purchase and well before renewal | Founder | Yes |

Steps 1 to 4 do not depend on the app. Step 7 needs steps 2 and 5. Step 8 needs steps 2 and 3. Step 10 needs steps 5 to 9 and the readiness list.

## 4. `theharvest.io/@handle`

The website and the public pages share an address but are two separate programs. Cloudflare sends `theharvest.io/@*` to the app and everything else to the website; routes take precedence over a custom domain on the same host.

Rules for the app change:

- On the website address the app answers only public `/@handle` pages, what those pages need to display, and their visitor actions (message, report, click count). Everything else is refused there, including sign-in, `/api/auth` and every ministry or account page.
- The write check accepts the website address for those visitor actions only.
- Visitors are always signed out there. Follow, answering an event with an account and sign-in open on `app.theharvest.io` and return to the page there.
- Page files (scripts, styles, fonts, images) must not clash with the website's. The builder proposes one method: files served from the app's address, or a reserved path. The website keeps `/@` and that path free.
- Canonical address, sharing and QR codes use `theharvest.io/@handle`. `app.theharvest.io/@handle` keeps working. It redirects only if a signed-in visitor can still follow and answer events, with no redirect loop.
- Without a separate website address (staging and local today) nothing changes.
- Tests: allowed and refused paths, refused writes from other addresses, no cookie set or read on the website address, no loop, light and dark, phone and computer.

If this proves unsafe, the fallback is a redirect from `theharvest.io/@handle` to `app.theharvest.io/@handle`. Printed links keep working either way.

## 5. Email

- Never turn on Cloudflare Email Routing for `theharvest.io`: it needs the domain's MX records, which belong to Spacemail.
- Keep one SPF record on `theharvest.io`, with Spacemail in it.
- App mail is sent from a subdomain, `mail.theharvest.io`, so its records and reputation stay apart from the mailboxes. Replies go to a mailbox that exists.
- Add DMARC for the main domain before setting up sending. Cloudflare otherwise creates a strict `p=reject` record on a sending domain that has none. Tighten only after Spacemail and app mail both pass.
- Newsletters and community email get their own sending identity later, under the existing email plan.
- `support@theharvestos.com` keeps forwarding, and staging keeps its sender, until the new address has been tested.

## 6. HTTPS

Cloudflare issues the certificates when an address is attached to a Worker. Set the zone to Full (strict) and Always Use HTTPS before the first web address goes live. Turn on HSTS only after all addresses have been stable, and without preload at first. Turn DNSSEC back on at Cloudflare once the zone is active and mail is verified; it goes off again before the registration transfer.

## 7. Risks

| Risk | Protection |
| --- | --- |
| Mail stops at the nameserver switch | DNSSEC off first; records compared before and after; test both ways; the old nameservers can be put back |
| Strict DMARC rejects our own mail | Watch-only first |
| A signed-in session leaks to the website | Host-only cookies; no sign-in on the website address |
| Website and app files overwrite each other | Reserved paths, tested in both repositories |
| Old links die | Keep `theharvestos.com` registered while printed links or QR codes may exist |
| Testers are signed out when staging moves | Expected once; they sign in again |
| Transfer lock | No transfer within 60 days of purchase or of a change to the owner's name or email |

## 8. Going back

Before production every step can be undone alone: old nameservers, removing the new staging address, or the previous settings. After production, keep both addresses answering while going back; browsers remember permanent redirects, so do not add one in the opposite direction.
