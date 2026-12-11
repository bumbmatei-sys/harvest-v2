# Founder decisions, 5 December 2026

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

## Transactional email on Cloudflare Email Service (founder decision 11 Dec 2026)

- Sign-in codes and other transactional email will be sent with Cloudflare Email Service (public beta) through the Workers `send_email` binding. This replaces the 26 Nov choice in CF-06 that sign-in mail stays on Resend.
- Resend stays as the backup, switched by one setting, `EMAIL_PROVIDER` (`cloudflare` or `resend`). It defaults to `resend` until the founder switches it, so a deploy changes nothing on its own.
- The sending domain is theharvestos.com, with the planned sender `noreply@theharvestos.com`. Its DNS records (SPF, DKIM, DMARC) are added later; nothing changes DNS now.
- On switch day, one real test sign-in email is sent to confirm delivery. Nothing else is sent for the check.
- Newsletter and community email stay on Amazon SES. Runbook: `docs/runbooks/email-sending.md`.
