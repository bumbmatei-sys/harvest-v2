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
- Design: `docs/superpowers/specs/2026-12-09-hc-18-referrals-design.md`. Its open questions still need the founder's answers before building.
