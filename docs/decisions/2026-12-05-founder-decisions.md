# Founder decisions, 5 December 2026

> The domain decisions below (theharvestos.com) were replaced on 24 December 2026 by `docs/decisions/2026-12-24-new-domain.md`.

These decisions are direction only. They activate nothing, approve no deployment and apply no production migration. Each one still goes through its own PR and review.

## Scope exceptions confirmed after the scope audit of the last 40 merged PRs

- **Tasks in depth is in scope.** Projects, statuses, subtasks, repeat, board and calendar views (spec `docs/superpowers/specs/2026-12-04-tasks-in-depth-design.md`, server #425) are approved by the founder as a scope exception under the "Scope freeze / exceptions" section of `docs/prd/professional-v1-launch-scope.md`. It extends the CRM system's follow-up tasks; it is not a seventh system. Whether `campaign_tasks` and the CRM tasks are unified stays open.
- **The creator page is the launch creator workspace.** `/creators/{tenantId}` (#440) counts as the individual-creator workspace that the 11 Nov Communities decision makes a launch requirement. Storefront features beyond its listings grid still need their own decision.
- **Bible is in scope, using open Bible translations only.** These are public-domain or openly licensed translations whose licence allows use in the app. No translation is added before its licence is checked and recorded. The free app's Bible tab may stay.
- **Events in the free app is in scope.** The Events tab may stay.
- **Campaigns and the social scheduler are built.** The remaining launch work for them is the exit evidence in `professional-v1-launch-scope.md` (systems 3 and 6), not new screens.

## Community points (#439)

- Only the member and the community's hosts can see a member's activity heat map. This is enforced on the server.
- The "Attend events" challenge goal is removed from the new-challenge form until a host attendance screen exists.
- Members get a switch to hide themselves from the leaderboard (server work queued; `harvest-communities.md` §6.6).

## Ledger charts

- The income and expenses screen gets charts built from items already approved and in the app: the chart26 pattern, the report bars card and the stat-card12 sparklines.

## HC-18 referrals between churches

- The receiving ministry's owner or admin chooses its referral liaison.
- The person shares their first name, exactly one contact (email or phone) and an optional note, with explicit consent to share them with one named church.
- A referral is readable for 90 days, then erased.
- The sending church stays responsible until the liaison accepts.
- Design: [HC-18 referrals](../superpowers/specs/2026-12-09-hc-18-referrals-design.md).

### Founder answers, 10 December 2026

1. Receiving ministry owners and admins can designate one or more staff members. A ministry without an eligible liaison cannot receive referrals and is absent from the destination list.
2. The person consents on their own device, or staff record verbal consent given in person with the date, staff member and wording version. The person must confirm they are 16 or older. Under-16s are excluded.
3. Both churches need an active direct link. Ending the link or losing verification on the receiving listing withdraws open referrals and erases their payload and consent evidence.
4. Owners, admins and staff with Connect follow-up access can send.
5. The versioned wording is “I agree that [Sending church] may share my first name, [email or phone] and my note with [Receiving church] so they can contact me.” The founder approves the final copy before activation.
6. Each sending church can send at most 20 referrals per day. The receiving church can report spam. Harvest staff can pause a church's sending through staff review. Notices are in-app only.
7. On acceptance the liaison can add the person to the receiving ministry's CRM, with source “Referral from [Sending church]” and the consent purpose recorded. The referral payload is erased 90 days after sending in every state, including when a CRM copy was made.
8. Data minimisation: after a liaison declines, the receiving church can no longer open the referral. Only pending (`sent`) and `accepted` referrals are readable by the receiving liaison. The sending church keeps its own view of the referral's status.

## Illustration system drawn in code (founder exception 11 Dec 2026)

- The founder said on 11 Dec 2026: "Just build them and it's fine." The illustration system (empty, success, error, no access, offline and 404 pictures, the Docs, Forms and Newsletter template covers and the Ads objective pictures) is drawn in code as a one-off exception to the 3 Dec rule against building visuals from scratch. Neither the kit's illustrations nor free packs fitted the app. The exception covers the illustration system only. Record: `docs/ui-sources.md`, "Illustration system drawn in code".

## Launch gate decisions (founder, 11 Dec 2026)

The founder answered "Go with your suggestions" to the five open privacy items in `docs/acceptance/launch-gate-privacy.md`. These are engineering-drafted choices, not legal advice. Nothing is switched on by recording them.

1. Giving and commerce provider: still undecided. Manual giving stays until the LLC; donor and buyer records, rights scope and statutory retention are decided together with the provider.
2. Social inbox: messages pulled from social accounts are kept 90 days, then deleted. Access and erasure requests are handled by the ministry inside Harvest, and Harvest passes deletion on to the social provider where its API allows; anything the provider still holds is explained in the notice.
3. Notices: Harvest supplies a default privacy notice that each ministry can adjust (the ministry owns its version). Sign-up stays adults only. Church-to-church referrals stay 16+ until a jurisdiction and safeguarding review.
4. Live content after account erasure (decided, not built yet; required before activation): the person's Live comments are deleted and stored mentions of them are removed; publishing a prayer on the wall does not restart its 30-, 90- or 180-day expiry.
5. Security incidents: the founder owns the breach log and signs off the DPIA. The lead supervisory authority follows where the company is established in the EU, decided with the LLC/company registration. Still open: the US state-law, health-data and transfer reviews, and sign-off of the hosted retention and alert rollout, all before activation.

Items 1 and 5 must be settled before opening to real users.

## Founder test launch (founder, 11 Dec 2026)

In chat on 11 Dec 2026 the founder asked to "launch the app so I can start testing it" once the phone screens are done, and answered "ok" to this plan:

1. Domain: theharvestos.com (marketing site), app on app.theharvestos.com, theharvestos.com/app redirects there.
2. A Neon restore point, then the pending migrations applied to production in one batch.
3. The Cloudflare hosting switch with a rollback plan.
4. Invite-only access.
5. Install on the founder's phone.

Sign-in and app email go through Cloudflare Email with Resend as backup (same day). Real payments, real social posting and messages to other people stay off.

Scope: this records direction only. Each step still needs its own explicit go-ahead at the time it is done: the production migration batch, the deployment and hosting switch, and any switch that turns a feature on. HC-02 gates stay off until their own activation approvals. CLAUDE.md's "no merge, deployment or production activation is authorized" still holds until those approvals are given.

## Transactional email on Cloudflare Email Service (founder decision 11 Dec 2026)

- Sign-in codes and other transactional email will be sent with Cloudflare Email Service (public beta) through the Workers `send_email` binding. This replaces the 26 Nov choice in CF-06 that sign-in mail stays on Resend.
- Resend stays as the backup, switched by one setting, `EMAIL_PROVIDER` (`cloudflare` or `resend`). It defaults to `resend` until the founder switches it, so a deploy changes nothing on its own.
- The sending domain is theharvestos.com, with the planned sender `noreply@theharvestos.com`. Its sending records (bounce MX, SPF, DKIM) and DMARC were set up in Cloudflare on 11 Dec 2026; this PR itself changes no DNS.
- On switch day, one real test sign-in email is sent to confirm delivery. Nothing else is sent for the check.
- Newsletter and community email stay on Amazon SES. Runbook: `docs/runbooks/email-sending.md`.

## Ministry page is link in bio (founder, 13 Dec 2026)

Answers to the ministry page and link in bio plan, given in chat on 13 Dec 2026. Direction only; nothing is built or activated by this record. Plan: [ministry page is link in bio](../plans/ministry-page-link-in-bio.md).

- **Staging shows every screen:** "Well turn everything on. How am I going to test all features if I don't see them?" Anything that reaches real people outside Harvest (public intake, email beyond the staging allowlist, social posting, webhooks) and payments stay off.
- **One public page:** "I still don't see the point of a ministry page. Ministry page is the link in bio. Later we will create websites as well." The separate Ministry page editor is retired; its facts move into link in bio and stay structured for the directory and referrals.
- **Email and phone:** one "Show on public page" switch each, off by default.
- **Tradition** becomes **Denomination**, with a short list plus Other.
- **One handle** for every public page, taken from link in bio.
- **Courses and products** appear on link in bio only as blocks the owner adds: "I add courses and products to link in bio only if I want to as a block/ component." No automatic Offerings tab.
- **Address:** keep `/l/<handle>` for now; a shorter one can come at launch.
- **Directory:** lists every ministry, evangelist and missionary, not churches only, with a type filter. This answers the open "churches only or every audience" question of 1 Dec.
- **Follow-up answers, same day:** the menu keeps the name "Link in bio" ("Link in bio not ministry page") and its place in the Public section with the website builder and the blog ("Link in bio in public. With website builder when it will be and blog."); About, service times and locations appear only as blocks the owner adds; the denomination list is Non-denominational, Baptist, Pentecostal, Charismatic, Evangelical, Methodist, Presbyterian, Lutheran, Anglican, Reformed, Adventist, Orthodox, Catholic, Other; the directory gets a public page where visitors browse it; evangelists and missionaries are verified with the same proof as churches (a document, or a website matching the email domain).
