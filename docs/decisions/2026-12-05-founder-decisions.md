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

## Launch gate decisions (founder, 11 Dec 2026)

The founder answered "Go with your suggestions" to the five open privacy items in `docs/acceptance/launch-gate-privacy.md`. These are engineering-drafted choices, not legal advice. Nothing is switched on by recording them.

1. Giving and commerce provider: still undecided. Manual giving stays until the LLC; donor and buyer records, rights scope and statutory retention are decided together with the provider.
2. Social inbox: messages pulled from social accounts are kept 90 days, then deleted. Access and erasure requests are handled by the ministry inside Harvest, and Harvest passes deletion on to the social provider where its API allows; anything the provider still holds is explained in the notice.
3. Notices: Harvest supplies a default privacy notice that each ministry can adjust (the ministry owns its version). Sign-up stays adults only. Church-to-church referrals stay 16+ until a jurisdiction and safeguarding review.
4. Live content after account erasure: the person's Live comments are deleted and stored mentions of them are removed; publishing a prayer on the wall does not restart its 30-, 90- or 180-day expiry.
5. Security incidents: the founder owns the breach log and signs off the DPIA. The lead supervisory authority follows where the company is established in the EU, decided with the LLC/company registration. The US state-law, health-data and transfer reviews stay open and are assigned before real users.

Founder test launch (approved 11 Dec 2026) proceeds invite-only with real payments, real social posting and messages to other people off, so these decisions do not block it; items 1 and 5 block opening to real users.
