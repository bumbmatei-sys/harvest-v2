# U07-09: the eight acceptance journeys

The journeys of `docs/prd/end-to-end-ministry-workflows.md` section 13. Success paths run at 390 and 1440 on synthetic records. "Not built" means the
feature does not exist yet, so there is nothing to refuse; "no test" means the refusal is expected but no test names it.

| Journey | Success path (tests/e2e) | Required refusals (tests/integration unless said) | Open |
|---|---|---|---|
| WF-01 evangelist | `u07-journeys` (project, task, expense, consented synthetic case, next step, report, archive, case still worked); `church-referrals`; `u07-follow-through` | duplicate submission `hc05-intake`; no consent and unauthorized counselor `hc13-follow-up-cases`; revocation `hc14-withdrawal`; declined referral `church-referrals`; plan cap `plan-entitlements`; case open after archive `follow-up-offers` | grace intake: not built |
| WF-02 church | `u07-repeating-events`; `serving`; `community-joining`; `u07-follow-through` | cancel dates and repeated request `event-series`; invite declined `serving-invitations`; pastoral role denied `hc13-follow-up-cases`; unlisted event hidden `public-events` | a daylight-saving change across a series: no test |
| WF-03 missionary | `u07-journeys` (mission, partner, gift, expense, report, update draft) | pledge is not a gift `cw-pledges`; currency, correction and void `ministry-ledger`, `campaign-report`; source edited after publish `linked-drafts`; retry `linked-drafts`; testimony question `linked-drafts`, e2e `u07-draft-targets` | |
| WF-04 creator | `u07-next-course`; `course-progress`; `community-shelf` | draft hidden and access denied `free-catalog`; unlink keeps the course, leaver loses view `community-shelf` | priced items stay closed (`catalog-landing`); revoked entitlement: no test |
| WF-05 nonprofit | `u07-journeys` (same records as WF-03: task, gift, expense, report) | repeated expense `ministry-ledger`; money hidden without Giving rights `campaign-report`; correction `ministry-ledger`; archive `campaign-archive` | |
| WF-06 believer | `churches-360`; `public-ministry`; `course-progress`; `personal-notes` | church-only and hidden profiles `minister-directory`; leaving keeps own things `member-remove-leave`; private notes in the person's own download only `personal-activity` | location refused by the browser: no test |
| WF-07 minister and church | `minister-invitation`; `u06-journey` | church-only visibility `minister-directory`; verified church only, block, decline `inquiries`; no automatic role `inquiries`; revoked listing `minister-directory` | expiry of an unanswered inquiry: see `inquiries` retention, no journey test |
| WF-08 templates and automatic steps | `campaign-wizard`; `u07-automatic-steps` | plan cap `plan-entitlements`; repeated application `campaign-wizard`; off by default, role, once per record, stop all `automatic-steps` | the configurable automation builder, provider status and out-of-order events: not built |
