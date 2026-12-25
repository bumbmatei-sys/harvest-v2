# U07-09: the eight acceptance journeys

The journeys of `docs/prd/end-to-end-ministry-workflows.md` section 13. Success paths run at 390 and 1440 on synthetic records, one file per journey:
`tests/e2e/journey-0X-name.spec.ts`. "Not built" means the feature does not exist yet, so there is nothing to refuse.

| Journey | Success path (tests/e2e) | Required refusals (tests/integration unless said) | Open |
|---|---|---|---|
| WF-01 evangelist | `journey-01-evangelist` (project, task, expense, consented synthetic case, next step, report, archive, case still worked); `church-referrals`; `u07-follow-through` | duplicate submission `hc05-intake`; no consent and unauthorized counselor `hc13-follow-up-cases`; revocation `hc14-withdrawal`; declined referral `church-referrals`; plan cap `plan-entitlements`; case open after archive `follow-up-offers` | grace intake: not built |
| WF-02 church | `journey-02-church` (weekly series made once, a date cancelled, volunteer accepts and declines, visitor consents without an account, follow-up for an owner only, optional group join and sermon course, gift); `u07-repeating-events`; `serving` | cancel dates, repeated request and the daylight-saving change `event-series`; invite declined `serving-invitations`; pastoral role denied `hc13-follow-up-cases`, `journey-02-church`; unlisted event hidden `public-events` | |
| WF-03 missionary | `journey-03-missionary` (mission, partner, gift, expense, report, update draft) | pledge is not a gift `cw-pledges`; currency, correction and void `ministry-ledger`, `campaign-report`; source edited after publish `linked-drafts`; retry `linked-drafts`; testimony question `linked-drafts`, e2e `u07-draft-targets` | the private workspace journal: after launch (founder, 25 December 2026) |
| WF-04 creator | `journey-04-creator` (draft closed, publish, community shelf, enrol, resume, finish, unlink keeps it, withdrawn closes); `u07-next-course`; `community-shelf` | draft hidden and access denied `free-catalog`; unlink keeps the course, leaver loses view `community-shelf`; access that has ended `free-catalog` | priced items stay closed (`catalog-landing`) |
| WF-05 nonprofit | `journey-05-nonprofit` (task, event, gift, repeated and voided expense, report, archive) | repeated expense `ministry-ledger`; money hidden without Giving rights `campaign-report`; correction `ministry-ledger`; archive `campaign-archive` | |
| WF-06 believer | `journey-06-believer` (public pages without an account, location refused, look without following, join, private note, leave); `churches-360`; `personal-notes` | location refused `journey-06-believer`; church-only and hidden profiles `minister-directory`; leaving keeps own things `member-remove-leave`; private notes in the person's own download only `personal-activity` | |
| WF-07 minister and church | `journey-07-minister` (churches-only profile, verified church invites, accept and decline, no role, hidden profile gone); `minister-invitation`; `u06-journey` | church-only visibility `minister-directory`; verified church only, block, decline `inquiries`; wrong recipient and no automatic role `journey-07-minister`, `inquiries`; expiry after 30 days `inquiries`; revoked listing `minister-directory` | |
| WF-08 templates and automatic steps | `journey-08-automation` (same request once, step on and off); `campaign-wizard`; `u07-automatic-steps` | plan cap `plan-entitlements`; repeated application `campaign-wizard`; off by default, role, once per record, stop all `automatic-steps` | the configurable automation builder, provider status and out-of-order events: not built |

## Recovery around the handoffs (U07-07)

`tests/e2e/u07-recovery.spec.ts`, at 390 and 1440, with no service worker so a save meant to be lost cannot get past the test.

| Case | What is checked |
|---|---|
| The connection drops while assigning a follow-up | said to be not saved; pressed again it saves once. When only the answer is lost, the second press is refused as out of date and it still counted once |
| The connection drops while answering a serving invitation | said to be not saved; the shift is taken once, whether the request or only the answer was lost |
| An admin becomes a viewer with a case open, then presses Assign | refused, nothing changed, the case is gone from their queue and Waiting |
| An invitation to serve is withdrawn while open, then Accept is pressed | refused, nobody is added, gone from Waiting |
