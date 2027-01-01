# Launch gate — roles

The gate remains off. The matrix calls Next route handlers with Better Auth session cookies and exercises PostgreSQL RLS under a restricted migration owner. The fixtures use synthetic records and block outbound network calls.

| Inventory status | Methods |
| --- | ---: |
| Explicit API methods | 1060 |
| Role matrix | 897 |
| Not covered by ministry roles | 163 |
| Pending route fixtures and assertions | 0 |
| Route methods fixed | 21 |

The matrix runs owner, admin, member, viewer, collaborators with and without applicable grants, a signed-in non-member, a signed-out caller and an owner of a different ministry. The original cases exercise every feature grant. Area matrices exercise both grant levels for the relevant feature and include an unrelated manage grant. Signed-out requests to these enabled routes receive 401. The route inventory below includes explicit Next handlers. Next's implicit HEAD and OPTIONS follow framework dispatch, and the auth catch-all has its own endpoint allowlist.

| Tested method | Owner | Admin | Member | Viewer | Matching collaborator grants | Other collaborators, non-member, other ministry |
| --- | --- | --- | --- | --- | --- | --- |
| GET contacts and contact detail | 200 | 200 | 200 | 403 | CRM view or manage | 403 |
| POST contacts | 201 | 201 | 201 | 403 | CRM manage | 403 |
| GET campaigns and campaign detail | 200 | 200 | 200 | 200 | Campaigns view or manage | 403 |
| POST campaigns | 201 | 201 | 201 | 403 | Campaigns manage | 403 |
| GET communities | 200 | 200 | 200 | 200 | Communities view or manage | 403 |
| POST communities | 201 | 201 | 403 | 403 | Communities manage | 403 |
| GET catalog | 200 | 200 | 200 | 200 | Catalog view or manage | 404 |
| POST catalog | 200 | 200 | 404 | 404 | Catalog manage | 404 |
| GET giving ledger and donor history | 200 | 200 | 403 | 403 | None | 403 |
| GET and POST rights requests | 200 / 201 | 200 / 201 | 403 | 403 | None | 403 |
| PUT members (update existing viewer) | 200 | 200 | 403 | 403 | None | 403 |
| GET social drafts | 200 | 200 | 404 | 404 | Social manage | 404 |
| POST social drafts | 201 | 201 | 404 | 404 | Social manage | 404 |

- GET and PATCH profile are account-scoped. Every signed-in actor can read and update their own profile, including non-members and other-ministry actors. Signed-out requests receive 401.
- Membership management checks ministry permission before resolving an email address. The regression test compares existing and unknown emails for denied callers.
- Contact detail returns the same 404 for a contact from another ministry and a missing contact ID when the caller can read the requested ministry. Collection reads check for synthetic data from each ministry.
- The inventory test fails when a route or explicit method is added or removed without updating this record. The Origin test uses the inventory to check every browser mutation at Next ingress. Auth POSTs validate Origin in the auth route. Signed webhooks, signed-token unsubscribe and the QA shortcut authenticate in their handlers.
- **No pending methods.** Every explicit API method is either in a role matrix or listed under "Not covered" with its reason. The community member routes under `/api/communities/[slug]` run against a published community with an active member, moderator and admin, a pending applicant and a banned member beside the ministry roles; each row names which of those relationships the route serves. Account pages that act on one person's own record (an appeal, an application) allow only that person.
- **File metadata (founder decision, 11 Dec).** `GET /api/workspaces/[tenantId]/files` needs Files access. Owners, admins, members and viewers keep their access, and so does a collaborator with Office at manage. Any other collaborator or guest receives the neutral 404. The catalog picker list (`?for=catalog`) also serves Catalog managers. Non-members and other ministries keep the 403 every ministry route gives.
- **Catalog picker scope (reviewer note).** The `?for=catalog` carve-out still shows a Catalog manager the metadata of every ready, non-social file in the ministry, not only files already used by the catalog. The matrix records this answer as it stands; narrowing it is a separate decision.
- **Gate evidence.** Every method has role evidence or a documented exclusion. Rows marked as switched off answer every signed-in caller with 404 here (ministry payments, church referrals, synthetic intake forms and assisted responses, event check-ins and passes, drive import search), so they prove only that nothing is reachable while off. The external blog sign-in runs against the synthetic provider outside production (owners and admins) and stays off in production.

## Area matrices

- Account profiles, onboarding, exports, deletion blockers, and workspace discovery and creation. [Account cases](../../tests/helpers/role-matrix/account.ts)
- Campaign planning, draft lifecycle, follow-up, and budget. The budget read case checks that members, viewers and collaborators (including Campaigns manage) receive plan and spend totals without expense rows or gift totals. Only owners and admins can record, change or void expenses, read the project's gift and expense transactions (`budget/transactions`) and save the plan in one transaction (`budget/plan`). [Campaign cases](../../tests/helpers/role-matrix/campaigns.ts)
- Catalog item drafts, publication settings, learner access, and progress. [Catalog cases](../../tests/helpers/role-matrix/catalog.ts)
- Events staff and community attendees, including calendar, RSVP, and private meeting preview. [Event cases](../../tests/helpers/role-matrix/events.ts)
- Community settings, categories, applications, and invitations. [Community cases](../../tests/helpers/role-matrix/communities.ts)
- Blog editor, planner, and destination reads. [Blog cases](../../tests/helpers/role-matrix/blog.ts)
- Giving ledger, pledges, receipts, expense records, and fundraising administration. [Giving cases](../../tests/helpers/role-matrix/giving.ts)
- Workspace settings, access management, invitations, profile, notifications, and ownership transfers. [Workspace cases](../../tests/helpers/role-matrix/workspace.ts)
- CRM people, companies, activity, consent, custom fields, and sensitive privacy actions. [CRM cases](../../tests/helpers/role-matrix/crm.ts)
- Docs, including ministry-visible documents, editor-only writes and version history. [Docs cases](../../tests/helpers/role-matrix/docs.ts)
- Newsletter audience, campaigns, templates, reporting, and sender settings. Subscriber records also depend on CRM contact access. [Newsletter cases](../../tests/helpers/role-matrix/newsletter.ts)
- Social drafts, planner, publishing status, schedules, and personal calendar links. [Social cases](../../tests/helpers/role-matrix/social.ts)
- CRM deals, pipelines and stages, tasks and projects, notes, notices, saved views, forms, imports, exports, reports, diagnostics and outbound webhooks. [CRM work cases](../../tests/helpers/role-matrix/crm-work.ts)
- Social inbox, auto-DM rules, approvals, linked accounts, analytics and media, on the synthetic in-memory provider. The ads proxy, legacy post endpoints and reply delivery are hard-off and answer every caller with 404. [Social operation cases](../../tests/helpers/role-matrix/social-ops.ts)
- Newsletter list membership, automations, campaign delivery steps, sender domains and identities, mailing address and signup forms. Signup forms and list removal also need CRM access. [Newsletter operation cases](../../tests/helpers/role-matrix/newsletter-ops.ts)
- Campaign Connect links and covers, community pictures and shelves, Connect privacy records, Discover listings, docs attachments and shares, follow-up cases, giving statements, fundraising covers, invitations, jobs, link in bio, Office and volunteer notices. The assistant, church referrals, Connect intake settings and ministry payments are switched off here and answer every caller, signed out included, with 404. [Workspace boundary cases](../../tests/helpers/role-matrix/workspace-misc.ts)
- Community member routes: chat channels and messages, direct messages, the forum, reports and moderation, notifications, the welcome card, joining and leaving, presence, member profiles, files, event replays, live events and their notes, plus the account appeal and application pages. The ministry's owner created the community, so they are its owner; ministry admins reach chat and live events through their ministry role. A member refused an action above their rank receives the route's documented 403, and everyone else the neutral 404. [Community member cases](../../tests/helpers/role-matrix/community-member.ts)
- Records beside the earlier matrices: account deletion, Discover saves and reports, external blog refresh and delivery, Connect link actions, exports and landing pages, church directory and network links, community shelves, points and review requests, docs imports, templates, shares and public links, uploads and covers for files, link in bio, campaign drafts, communities and fundraising, follow-up writes, giving statement review, invitation links, Office bookmarks, ministry profile images, rights request updates, service planning and volunteers. Social approval notices, reply receipts and media upload steps are in the social operation cases; newsletter run logs and image confirmation in the newsletter operation cases; schedule removal in the social cases. [Workspace record cases](../../tests/helpers/role-matrix/workspace-records.ts)
- Community live comments, prayer and the control room, which are switched off and answer every caller with 404. [Community live cases](../../tests/helpers/role-matrix/community-live.ts)
- **Boundary rows.** Some rows use fresh identifiers or a step that needs a signed dispatch, so a permitted caller receives the route's own not-found, validation or stale answer while every other caller is refused first and nothing changes. Those rows prove the role boundary; each module's own suite proves the success path.

## Fixed methods

| Method | Fix |
| --- | --- |
| `POST /api/workspaces/[tenantId]/campaigns/drafts/[draftId]/discard` | Resolve Campaigns manage in the PostgreSQL draft-update trigger, matching the route permission and row policy. |
| `PUT /api/workspaces/[tenantId]/catalog/[itemId]` | Let Catalog managers refresh their own course and product Discover control rows after a draft edit. |
| `PUT /api/workspaces/[tenantId]/catalog/[itemId]/state` | Apply the same Discover refresh permission to state changes. |
| `PUT /api/workspaces/[tenantId]/catalog/[itemId]/publication` | Apply the same Discover refresh permission to publication settings. |
| `PUT /api/workspaces/[tenantId]/catalog/[itemId]/landing` | Apply the same Discover refresh permission to landing page edits. |
| `GET /api/workspaces/[tenantId]/events` | Resolve Communities manage before listing staff-visible events. |
| `GET /api/workspaces/[tenantId]/events/[eventId]` | Resolve Communities manage before reading staff-visible event details. |
| `PUT /api/workspaces/[tenantId]/events/[eventId]` | Resolve Communities manage before saving an event. |
| `PATCH /api/workspaces/[tenantId]/events/[eventId]` | Resolve Communities manage before transitioning an event. |
| `GET /api/workspaces/[tenantId]/events/[eventId]/calendar` | Use the scoped event permission when generating a calendar file. |
| `GET /api/workspaces/[tenantId]/events/[eventId]/roster` | Use the scoped staff permission on the roster. |
| `POST /api/workspaces/[tenantId]/events/[eventId]/join` | Use the scoped staff permission for a meeting-link preview. Attendee joins still require admission. |
| `PUT /api/workspaces/[tenantId]/events/[eventId]/communities/[communityId]` | Resolve the grant before adding a same-ministry placement. |
| `DELETE /api/workspaces/[tenantId]/events/[eventId]/communities/[communityId]` | Resolve the grant before removing a same-ministry placement. |
| `GET /api/workspaces/[tenantId]/events/[eventId]/cover` | Use the scoped staff permission for cover reads. |
| `PUT /api/workspaces/[tenantId]/events/[eventId]/cover` | Use the scoped staff permission for cover changes. |
| `POST /api/workspaces/[tenantId]/events/[eventId]/cover/uploads` | Use the scoped staff permission when creating a cover upload. |
| `POST /api/workspaces/[tenantId]/events/[eventId]/cover/uploads/[fileId]/confirm` | Use the scoped staff permission and enforce the existing uploader check. |
| `DELETE /api/workspaces/[tenantId]/newsletter/audience/lists/[listId]/people` | Answer 404, not 500, when the caller cannot reach the person's CRM contact, matching how adding people treats an unreachable contact. |
| `PUT /api/communities/[slug]/chat/settings` | Answer a refused save with the neutral 404 unless the caller is an active member of the published community, so outsiders and a draft community's address no longer receive 403; members below chat admin keep the documented 403, and an owner can still switch chat back on. |
| `GET /api/workspaces/[tenantId]/files` | Refuse file metadata to a collaborator or guest without Files access with the neutral 404 (founder decision, 11 Dec). |

## Sign-in and request integrity

| Check | Evidence |
| --- | --- |
| Email code | [Auth integration](../../tests/integration/auth.test.ts) tests six digits, ten-minute expiry, single use and a five-guess lockout per code. Issuance is capped at one per minute, five per hour and 20 per day per normalized email. PostgreSQL-backed IP limits allow three issuance requests and ten verification requests per minute. Synthetic mail failure testing checks that codes and provider details stay out of logs. |
| Session cookie | The HTTPS auth route sets an HttpOnly, Secure, SameSite=Lax cookie with a seven-day lifetime. The server refreshes active sessions at most daily and rejects expired sessions. Tests exercise issue, refresh and expiry, along with private, no-store responses without raw session tokens. The existing rolling expiry allows continuously active sessions to keep renewing. There is no separate shorter idle timer or absolute session cap. [Auth integration](../../tests/integration/auth.test.ts) |
| Device sign-out and all-device revocation | The auth route tests current-session sign-out and `POST /api/auth/revoke-sessions` with two cookies for one account and a third for another account. Revocation clears the caller's cookie and invalidates their sessions. The all-device operation is exposed through the API. Account settings still need a user-facing action if it is required at launch. [Auth integration](../../tests/integration/auth.test.ts) |
| Origin checks | Next ingress rejects missing and foreign Origins for inventoried browser POST, PUT, PATCH and DELETE requests. Auth POSTs verify Origin after checking the endpoint allowlist, and buffered Worker API routes use the same policy. Worker storage uploads check Origin with the signed transfer grant. Authenticated route wrappers also keep their own checks. [Ingress test](../../tests/integration/launch-gate-roles.test.ts) · [auth test](../../tests/integration/auth.test.ts) |
| Delegated POSTs | Provider callbacks verify signatures. Newsletter and community one-click unsubscribes use scoped tokens with a neutral response. QA shortcut POSTs require the gated preview secret. These callers can use their specified credentials without a browser Origin. [Newsletter end-to-end](../../tests/integration/newsletter-nl08-end-to-end.test.ts) · [community email](../../tests/integration/community-email.test.ts) · [social webhook](../../tests/integration/social-webhook-db.test.ts) · [QA shortcut](../../tests/integration/qa-shortcut.test.ts) |
| Production QA boundary | [QA configuration tests](../../tests/unit/qa-sign-in.test.ts) verify the production and preview build boundaries. [QA OTP integration](../../tests/integration/qa-sign-in.test.ts) verifies a QA code issued in synthetic mode cannot be read or redeemed under production settings. [QA shortcut integration](../../tests/integration/qa-shortcut.test.ts) verifies production returns 404 without a session. |

## API route inventory

| Route | Exported methods | Role matrix methods |
| --- | --- | --- |
| `/api/account/activity` | GET | GET |
| `/api/account/activity/feed` | GET, POST | GET, POST |
| `/api/account/authors` | GET, PUT | GET, PUT |
| `/api/account/bible/saved` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/account/bible/saved/upload` | POST | POST |
| `/api/account/blocked` | GET | GET |
| `/api/account/calendar` | GET | GET |
| `/api/account/churches` | GET, POST | GET, POST |
| `/api/account/churches/[tenantId]` | GET | GET |
| `/api/account/churches/[tenantId]/inquiry` | POST | POST |
| `/api/account/churches/[tenantId]/report` | POST | POST |
| `/api/account/community-appeals` | POST | POST |
| `/api/account/community-applications/[applicationId]` | PATCH | PATCH |
| `/api/account/community-calendar` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/account/community-invites/[inviteId]` | DELETE | DELETE |
| `/api/account/correction-requests` | GET, POST | GET, POST |
| `/api/account/data` | POST | POST |
| `/api/account/delete` | GET, POST | GET, POST |
| `/api/account/devices` | GET, DELETE | GET, DELETE |
| `/api/account/donation-receipts` | GET | GET |
| `/api/account/donation-receipts/[receiptId]/manage` | POST | POST |
| `/api/account/email` | POST, PUT | — |
| `/api/account/events` | GET | GET |
| `/api/account/events/[tenantId]/[eventId]/calendar` | GET | GET |
| `/api/account/events/[tenantId]/[eventId]/link` | GET | GET |
| `/api/account/export-allowance` | GET | — |
| `/api/account/first-steps` | GET, PUT | GET, PUT |
| `/api/account/following` | GET, POST | GET, POST |
| `/api/account/home-church` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/account/home-prefs` | GET, PUT | GET, PUT |
| `/api/account/inquiries` | GET | GET |
| `/api/account/inquiries/[inquiryId]` | POST, DELETE | POST, DELETE |
| `/api/account/learning` | GET | GET |
| `/api/account/legal` | POST | — |
| `/api/account/minister-profile` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/account/ministers` | GET | GET |
| `/api/account/ministers/[ministerId]` | GET | GET |
| `/api/account/ministers/[ministerId]/photo` | GET | GET |
| `/api/account/ministers/[ministerId]/report` | POST | POST |
| `/api/account/ministry-address` | GET | — |
| `/api/account/ministry-questions` | POST | POST |
| `/api/account/notes` | GET, POST | GET, POST |
| `/api/account/notifications` | GET, POST | GET, POST |
| `/api/account/notifications/kinds` | GET, PUT | GET, PUT |
| `/api/account/notifications/unread` | GET | GET |
| `/api/account/onboarding` | POST | POST |
| `/api/account/onboarding/resume` | PUT, DELETE | PUT, DELETE |
| `/api/account/photo` | PUT, DELETE | — |
| `/api/account/photo/[userId]` | GET | — |
| `/api/account/pins` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/account/places` | GET | GET |
| `/api/account/prayers` | GET, POST | GET, POST |
| `/api/account/profile` | GET, PUT | GET, PUT |
| `/api/account/public-address` | GET, PUT | GET, PUT |
| `/api/account/public-address/web-page` | PUT | PUT |
| `/api/account/reading-plans` | GET, POST | GET, POST |
| `/api/account/reading-plans/[planId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/account/reading-plans/[planId]/saved` | PUT, DELETE | PUT, DELETE |
| `/api/account/reminders` | POST | POST |
| `/api/account/resources` | GET | GET |
| `/api/account/saved-posts` | GET, PUT | GET, PUT |
| `/api/account/serving` | GET | GET |
| `/api/account/serving/invitations` | GET, POST, PUT | GET, POST, PUT |
| `/api/account/serving/services/[serviceId]` | GET | GET |
| `/api/account/serving/services/[serviceId]/files/[position]` | GET | GET |
| `/api/auth/[...all]` | GET, POST | — |
| `/api/bible/books` | GET | — |
| `/api/bible/chapter` | GET | — |
| `/api/bible/search` | GET | — |
| `/api/bible/verses` | GET | — |
| `/api/bible/versions` | GET | — |
| `/api/campaign-invitations/accept` | POST | — |
| `/api/catalog/[slug]` | GET | — |
| `/api/catalog/[slug]/author-photo` | GET | — |
| `/api/catalog/[slug]/content` | GET | — |
| `/api/catalog/[slug]/cover` | GET | — |
| `/api/catalog/[slug]/enrolment` | POST, DELETE | — |
| `/api/catalog/[slug]/files/[fileId]` | GET | GET |
| `/api/catalog/[slug]/files/[fileId]/inline` | GET | GET |
| `/api/catalog/[slug]/lessons/[lessonId]/attachments/[fileId]` | GET | — |
| `/api/catalog/[slug]/lessons/[lessonId]/note` | PUT | — |
| `/api/catalog/[slug]/lessons/[lessonId]/progress` | PUT | — |
| `/api/catalog/[slug]/more` | GET | — |
| `/api/catalog/[slug]/photo` | GET | — |
| `/api/catalog/[slug]/resources` | GET | — |
| `/api/catalog/[slug]/review` | PUT | — |
| `/api/catalog/[slug]/sample/[page]` | GET | — |
| `/api/church-referrals` | POST | POST |
| `/api/communities/[slug]/chat/channels` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/channels/[channelId]` | PUT, DELETE | PUT, DELETE |
| `/api/communities/[slug]/chat/channels/[channelId]/members` | PUT | PUT |
| `/api/communities/[slug]/chat/channels/[channelId]/messages` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/channels/[channelId]/mute` | PUT | PUT |
| `/api/communities/[slug]/chat/channels/[channelId]/read` | PUT | PUT |
| `/api/communities/[slug]/chat/channels/[channelId]/selection` | GET | GET |
| `/api/communities/[slug]/chat/channels/reorder` | PUT | PUT |
| `/api/communities/[slug]/chat/dms` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/block` | POST | POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/hide` | POST | POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/messages` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/mute` | POST | POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/read` | PUT | PUT |
| `/api/communities/[slug]/chat/dms/[conversationId]/report` | POST | POST |
| `/api/communities/[slug]/chat/dms/[conversationId]/unblock` | POST | POST |
| `/api/communities/[slug]/chat/dms/blocks` | POST, DELETE | POST, DELETE |
| `/api/communities/[slug]/chat/dms/messages/[messageId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/communities/[slug]/chat/dms/messages/[messageId]/restore` | POST | POST |
| `/api/communities/[slug]/chat/dms/people` | GET | GET |
| `/api/communities/[slug]/chat/dms/preferences` | PUT | PUT |
| `/api/communities/[slug]/chat/dms/reports` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/dms/reports/[reportId]/decide` | POST | POST |
| `/api/communities/[slug]/chat/dms/reports/[reportId]/evidence` | POST | POST |
| `/api/communities/[slug]/chat/messages/[messageId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/communities/[slug]/chat/messages/[messageId]/moderate` | POST | POST |
| `/api/communities/[slug]/chat/messages/[messageId]/reactions` | POST | POST |
| `/api/communities/[slug]/chat/messages/[messageId]/restore` | POST | POST |
| `/api/communities/[slug]/chat/moderation/held` | GET | GET |
| `/api/communities/[slug]/chat/reports` | GET, POST | GET, POST |
| `/api/communities/[slug]/chat/reports/[reportId]/decide` | POST | POST |
| `/api/communities/[slug]/chat/settings` | GET, PUT | GET, PUT |
| `/api/communities/[slug]/chat/state` | GET | GET |
| `/api/communities/[slug]/chat/support` | GET, POST, PATCH | GET, POST, PATCH |
| `/api/communities/[slug]/chat/support/[conversationId]/messages` | POST | POST |
| `/api/communities/[slug]/classroom` | GET | GET |
| `/api/communities/[slug]/comments/[commentId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/communities/[slug]/count` | POST | — |
| `/api/communities/[slug]/events/[eventId]/replay` | GET, PUT | GET, PUT |
| `/api/communities/[slug]/files` | POST | POST |
| `/api/communities/[slug]/files/[fileId]` | GET | GET |
| `/api/communities/[slug]/files/[fileId]/confirm` | POST | POST |
| `/api/communities/[slug]/harvest-report` | POST | — |
| `/api/communities/[slug]/harvest-reports` | POST | POST |
| `/api/communities/[slug]/join` | POST | POST |
| `/api/communities/[slug]/join-answers` | GET | GET |
| `/api/communities/[slug]/leave` | POST | POST |
| `/api/communities/[slug]/likes` | POST | POST |
| `/api/communities/[slug]/live` | GET, POST | GET, POST |
| `/api/communities/[slug]/live/[eventId]` | GET, PUT | GET, PUT |
| `/api/communities/[slug]/live/[eventId]/comments` | GET, POST | GET, POST |
| `/api/communities/[slug]/live/[eventId]/comments/[commentId]/moderation` | POST | POST |
| `/api/communities/[slug]/live/[eventId]/comments/[commentId]/report` | POST | POST |
| `/api/communities/[slug]/live/[eventId]/comments/moderation` | GET | GET |
| `/api/communities/[slug]/live/[eventId]/cover` | GET | GET |
| `/api/communities/[slug]/live/[eventId]/donation-link` | GET, PUT | GET, PUT |
| `/api/communities/[slug]/live/[eventId]/heartbeat` | POST | POST |
| `/api/communities/[slug]/live/[eventId]/notes` | GET | GET |
| `/api/communities/[slug]/live/[eventId]/notes/manage` | GET, POST | GET, POST |
| `/api/communities/[slug]/live/[eventId]/prayer` | GET, POST | GET, POST |
| `/api/communities/[slug]/live/[eventId]/prayer/review` | GET | GET |
| `/api/communities/[slug]/live/[eventId]/prayer/review/[requestId]` | PATCH | PATCH |
| `/api/communities/[slug]/live/control-room` | GET | GET |
| `/api/communities/[slug]/live/control-room/[eventId]` | GET, POST | GET, POST |
| `/api/communities/[slug]/member-invite` | POST, PUT, PATCH | POST, PUT, PATCH |
| `/api/communities/[slug]/members/[userId]` | GET | GET |
| `/api/communities/[slug]/moderation` | POST | POST |
| `/api/communities/[slug]/moderation/appeals` | GET, POST | GET, POST |
| `/api/communities/[slug]/moderation/held` | GET, POST | GET, POST |
| `/api/communities/[slug]/moderation/history` | GET | GET |
| `/api/communities/[slug]/moderation/members` | GET, POST | GET, POST |
| `/api/communities/[slug]/moderation/reports` | GET | GET |
| `/api/communities/[slug]/moderation/reports/[reportId]` | POST | POST |
| `/api/communities/[slug]/moderation/revisions` | GET | GET |
| `/api/communities/[slug]/moderation/warnings` | POST | POST |
| `/api/communities/[slug]/notifications` | GET | GET |
| `/api/communities/[slug]/notifications/email` | PUT | PUT |
| `/api/communities/[slug]/notifications/preferences` | PUT | PUT |
| `/api/communities/[slug]/notifications/read` | POST | POST |
| `/api/communities/[slug]/notifications/welcome/dismiss` | POST | POST |
| `/api/communities/[slug]/posts` | POST | POST |
| `/api/communities/[slug]/posts/[postId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/communities/[slug]/posts/[postId]/comments` | POST | POST |
| `/api/communities/[slug]/posts/linkable-items` | GET | GET |
| `/api/communities/[slug]/presence` | GET, POST | GET, POST |
| `/api/communities/[slug]/profile` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/communities/[slug]/profile/withdraw` | POST | POST |
| `/api/communities/[slug]/reports` | POST | POST |
| `/api/communities/[slug]/search` | GET | GET |
| `/api/communities/[slug]/warnings/[warningId]` | POST | POST |
| `/api/communities/[slug]/welcome` | GET | GET |
| `/api/communities/email-feedback` | POST | — |
| `/api/communities/unsubscribe` | POST | — |
| `/api/connect/invitations/claim` | POST | — |
| `/api/connect/invitations/continuation` | GET | — |
| `/api/connect/invitations/prepare` | POST | — |
| `/api/connect/rights` | POST | — |
| `/api/discover` | GET | — |
| `/api/discover/listings` | GET | — |
| `/api/discover/reports` | POST | POST |
| `/api/discover/saves` | POST, DELETE | POST, DELETE |
| `/api/f/[slug]` | GET | — |
| `/api/f/[slug]/submit` | POST | — |
| `/api/feeds/communities/[file]` | GET | — |
| `/api/feeds/social/[file]` | GET | — |
| `/api/files/public/[tenantId]/[fileId]` | GET | — |
| `/api/files/scan-answer` | POST | — |
| `/api/health` | GET | — |
| `/api/help/issues` | GET | — |
| `/api/help/issues/[issueId]/me-too` | PUT, DELETE | — |
| `/api/help/news` | GET | — |
| `/api/help/pictures/[pictureId]` | GET | — |
| `/api/help/reports` | GET, POST | — |
| `/api/help/reports/[reportId]` | GET, POST | — |
| `/api/help/reports/[reportId]/pictures` | POST | — |
| `/api/integrations/ads/webhook/[provider]` | POST | — |
| `/api/integrations/blog/image/[id]` | GET, HEAD | — |
| `/api/integrations/social/posting-media/[token]` | GET, HEAD | — |
| `/api/integrations/social/webhook/[provider]` | POST | — |
| `/api/integrations/webhook/[provider]` | POST | — |
| `/api/newsletter/callback` | POST | — |
| `/api/newsletter/confirm` | POST | — |
| `/api/newsletter/confirmation-sink` | GET | — |
| `/api/newsletter/link` | GET, HEAD | — |
| `/api/newsletter/signup` | GET, POST | — |
| `/api/newsletter/unsubscribe` | GET, POST | — |
| `/api/payments/stripe/connect-webhook` | POST | — |
| `/api/platform/church-referrals` | GET, PATCH | — |
| `/api/platform/churches/[tenantId]/decision` | POST | — |
| `/api/platform/churches/[tenantId]/verification` | PUT | — |
| `/api/platform/churches/queue` | GET | — |
| `/api/platform/communities/appeals/[id]/decline` | POST | — |
| `/api/platform/communities/reports` | GET | — |
| `/api/platform/communities/reports/[id]/resolve` | POST | — |
| `/api/platform/communities/takedowns` | POST | — |
| `/api/platform/discover/ministries/[tenantId]/standing` | POST | — |
| `/api/platform/discover/queue` | GET | — |
| `/api/platform/discover/reports` | GET | — |
| `/api/platform/discover/reports/[id]/resolve` | POST | — |
| `/api/platform/discover/reviews/[id]/decision` | POST | — |
| `/api/platform/giving/ministries/[tenantId]/standing` | POST | — |
| `/api/platform/giving/reports` | GET | — |
| `/api/platform/giving/reports/[id]/resolve` | POST | — |
| `/api/platform/help/messages/[messageId]` | DELETE | — |
| `/api/platform/help/pictures/[pictureId]` | GET, DELETE | — |
| `/api/platform/help/published` | GET, PUT | — |
| `/api/platform/help/reports` | GET | — |
| `/api/platform/help/reports/[reportId]` | GET, POST | — |
| `/api/platform/inquiries/[inquiryId]/resolution` | PUT | — |
| `/api/platform/inquiries/reports` | GET | — |
| `/api/platform/join` | POST | — |
| `/api/platform/ministers/[ministerId]/suspension` | PUT | — |
| `/api/platform/ministers/reports` | GET | — |
| `/api/platform/ministries/search` | POST | — |
| `/api/platform/reading-plans` | GET | — |
| `/api/platform/reading-plans/[planId]/decision` | POST | — |
| `/api/platform/second-check` | GET, POST | — |
| `/api/platform/team` | GET | — |
| `/api/platform/team/invitations` | POST | — |
| `/api/platform/team/invitations/[invitationId]` | DELETE | — |
| `/api/platform/team/members/[userId]` | PATCH, DELETE | — |
| `/api/platform/team/members/[userId]/reset` | POST | — |
| `/api/profile` | GET, PATCH | GET, PATCH |
| `/api/public/blog/[handle]/[slug]/heart` | PUT, DELETE | — |
| `/api/public/booking/[token]` | GET | — |
| `/api/public/booking/[token]/calendar` | GET | — |
| `/api/public/booking/[token]/cancel` | POST | — |
| `/api/public/booking/[token]/join` | GET, POST | — |
| `/api/public/booking/[token]/move` | POST | — |
| `/api/public/booking/[token]/slots` | GET | — |
| `/api/public/churches` | GET | — |
| `/api/public/churches/[tenantId]` | GET | — |
| `/api/public/churches/map` | POST | — |
| `/api/public/churches/nearby` | POST | — |
| `/api/public/connect/[kind]/[code]/course` | POST | — |
| `/api/public/connect/[kind]/[code]/responses` | POST | — |
| `/api/public/connect/invitations` | POST | — |
| `/api/public/connect/rights` | POST | — |
| `/api/public/ministries/[tenantId]/authors/[authorId]` | GET | — |
| `/api/public/ministries/[tenantId]/catalog` | GET | — |
| `/api/public/ministries/[tenantId]/page` | GET | — |
| `/api/public/ministries/[tenantId]/payments/checkout` | POST | — |
| `/api/public/ministries/[tenantId]/profile` | GET | — |
| `/api/public/ministries/[tenantId]/profile/images/[field]` | GET | — |
| `/api/qa/otp` | GET | — |
| `/api/qa/sign-in` | GET, POST | — |
| `/api/reading-plans` | GET | — |
| `/api/reading-plans/[planId]` | GET | — |
| `/api/reading-plans/[planId]/cover` | GET | — |
| `/api/trips/[ministryId]/[campaignId]/photos` | GET, POST | — |
| `/api/trips/[ministryId]/[campaignId]/photos/[photoId]` | GET, DELETE | — |
| `/api/vitals` | POST | — |
| `/api/workspace-invitations/accept` | POST | — |
| `/api/workspace-invitations/decline` | POST | — |
| `/api/workspace-invitations/preview` | POST | — |
| `/api/workspaces` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/access` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/appearance` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/assistant/conversations` | GET, POST, OPTIONS | GET, POST |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]` | GET, PATCH, DELETE, OPTIONS | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/messages` | POST, OPTIONS | POST |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/cancel` | POST, OPTIONS | POST |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/events` | GET, OPTIONS | GET |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/start` | POST, OPTIONS | POST |
| `/api/workspaces/[tenantId]/assistant/usage` | GET, OPTIONS | GET |
| `/api/workspaces/[tenantId]/audience` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/automatic-steps` | GET, POST, PUT, DELETE | GET, POST, PUT, DELETE |
| `/api/workspaces/[tenantId]/blog` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/blog/destinations` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/blog/destinations/[connectionId]` | POST | POST |
| `/api/workspaces/[tenantId]/blog/planner` | GET | GET |
| `/api/workspaces/[tenantId]/blog/posts` | POST | POST |
| `/api/workspaces/[tenantId]/blog/posts/[postId]` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/album` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/author` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/destinations` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/slug` | GET | GET |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/state` | POST | POST |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/team-photos` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/team-photos/[photoId]` | GET, DELETE | GET, DELETE |
| `/api/workspaces/[tenantId]/booking` | GET | GET |
| `/api/workspaces/[tenantId]/booking/bookings` | GET | GET |
| `/api/workspaces/[tenantId]/booking/bookings/[id]` | GET | GET |
| `/api/workspaces/[tenantId]/booking/bookings/[id]/cancel` | POST | POST |
| `/api/workspaces/[tenantId]/booking/bookings/[id]/host` | POST | POST |
| `/api/workspaces/[tenantId]/booking/bookings/[id]/move` | POST | POST |
| `/api/workspaces/[tenantId]/booking/bookings/[id]/slots` | GET | GET |
| `/api/workspaces/[tenantId]/booking/days-off` | POST | POST |
| `/api/workspaces/[tenantId]/booking/days-off/[id]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/booking/kinds` | POST | POST |
| `/api/workspaces/[tenantId]/booking/kinds/[id]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/booking/me` | PUT | PUT |
| `/api/workspaces/[tenantId]/campaigns` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/archive` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/milestones` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/milestones/[milestoneId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/tasks` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/tasks/[taskId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/expenses` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/expenses/[expenseId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/lines` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/lines/[lineId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/plan` | PUT | PUT |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/transactions` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/checklist` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect-metrics` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/forms` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/actions` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/export` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/landing` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/landing/publish` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/responses` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/responses/assisted/[kind]/[code]` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/cover` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/events` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/follow-up` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/links` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/overview` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/report` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/status` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/summary` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/team` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/tools` | PUT | PUT |
| `/api/workspaces/[tenantId]/campaigns/drafts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/discard` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/finish` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/invitations` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/invitations/[invitationId]/revoke` | POST | POST |
| `/api/workspaces/[tenantId]/campaigns/picker` | GET | GET |
| `/api/workspaces/[tenantId]/catalog` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/catalog/[itemId]` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/author` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/cover` | GET | GET |
| `/api/workspaces/[tenantId]/catalog/[itemId]/landing` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/landing/reviews/[userId]` | PUT | PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/look-inside` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/catalog/[itemId]/next` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/progress` | GET | GET |
| `/api/workspaces/[tenantId]/catalog/[itemId]/publication` | PUT | PUT |
| `/api/workspaces/[tenantId]/catalog/[itemId]/state` | PUT | PUT |
| `/api/workspaces/[tenantId]/catalog/analytics` | GET | GET |
| `/api/workspaces/[tenantId]/catalog/your-access` | GET | GET |
| `/api/workspaces/[tenantId]/church-directory` | GET, POST, PUT | GET, POST, PUT |
| `/api/workspaces/[tenantId]/church-network` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/church-network/[linkId]` | GET, PATCH, DELETE | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/church-referrals` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/church-referrals/[referralId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/church-referrals/liaisons` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/church-referrals/notices` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/closing` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/workspaces/[tenantId]/closing/events/[eventId]` | POST | POST |
| `/api/workspaces/[tenantId]/communities` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/communities/[communityId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/communities/[communityId]/applications` | GET | GET |
| `/api/workspaces/[tenantId]/communities/[communityId]/applications/[applicationId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/communities/[communityId]/archive` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/catalog` | PUT | PUT |
| `/api/workspaces/[tenantId]/communities/[communityId]/catalog/[itemId]` | PUT, DELETE | PUT, DELETE |
| `/api/workspaces/[tenantId]/communities/[communityId]/categories` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/categories/[categoryId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/communities/[communityId]/cover-image/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/communities/[communityId]/cover-image/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/cover-image/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/invites` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/invites/[inviteId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture` | GET | GET |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/points` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/publish` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/review-request` | POST | POST |
| `/api/workspaces/[tenantId]/communities/[communityId]/stats` | GET | GET |
| `/api/workspaces/[tenantId]/communities/email-suppressions` | GET, DELETE | GET, DELETE |
| `/api/workspaces/[tenantId]/companies` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/companies/[companyId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/companies/[companyId]/activity` | GET | GET |
| `/api/workspaces/[tenantId]/companies/[companyId]/fields` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/companies/[companyId]/timeline` | GET | GET |
| `/api/workspaces/[tenantId]/connect/contact-decrypt-audit` | GET | GET |
| `/api/workspaces/[tenantId]/connect/links` | GET | GET |
| `/api/workspaces/[tenantId]/connect/responses` | GET | GET |
| `/api/workspaces/[tenantId]/connect/settings` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/contacts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/contacts/[contactId]/activity` | GET | GET |
| `/api/workspaces/[tenantId]/contacts/[contactId]/companies` | POST | POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]/companies/[companyId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/contacts/[contactId]/consents` | POST | POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]/erase` | POST | POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]/fields` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/contacts/[contactId]/merge` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]/restriction` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/contacts/[contactId]/star` | PUT | PUT |
| `/api/workspaces/[tenantId]/contacts/[contactId]/timeline` | GET | GET |
| `/api/workspaces/[tenantId]/contacts/kinds` | POST | POST |
| `/api/workspaces/[tenantId]/content` | GET | GET |
| `/api/workspaces/[tenantId]/crm/associations` | POST | POST |
| `/api/workspaces/[tenantId]/crm/deals` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]/move` | POST | POST |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]/timeline` | GET | GET |
| `/api/workspaces/[tenantId]/crm/diagnostics` | GET | GET |
| `/api/workspaces/[tenantId]/crm/export` | GET | GET |
| `/api/workspaces/[tenantId]/crm/export/count` | GET | GET |
| `/api/workspaces/[tenantId]/crm/fields` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/fields/[fieldId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/crm/forms` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/forms/[formId]` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/duplicate` | POST | POST |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/publication` | POST | POST |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/responses` | GET | GET |
| `/api/workspaces/[tenantId]/crm/forms/responses/purge` | POST | POST |
| `/api/workspaces/[tenantId]/crm/imports` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/imports/[importId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/commit` | POST | POST |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/preview` | POST | POST |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/report` | GET | GET |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/rollback` | POST | POST |
| `/api/workspaces/[tenantId]/crm/inactive-contacts` | GET | GET |
| `/api/workspaces/[tenantId]/crm/notes` | POST | POST |
| `/api/workspaces/[tenantId]/crm/notes/[noteId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/crm/notifications` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/notifications/preferences` | PUT | PUT |
| `/api/workspaces/[tenantId]/crm/notifications/unread-count` | GET | GET |
| `/api/workspaces/[tenantId]/crm/pipelines` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/pipelines/[pipelineId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/crm/pipelines/[pipelineId]/stages` | POST, PUT | POST, PUT |
| `/api/workspaces/[tenantId]/crm/reports` | GET | GET |
| `/api/workspaces/[tenantId]/crm/reports/export` | GET | GET |
| `/api/workspaces/[tenantId]/crm/sources/options` | GET | GET |
| `/api/workspaces/[tenantId]/crm/stages/[stageId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/crm/task-projects` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/task-projects/[projectId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/crm/tasks` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/tasks/[taskId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/crm/tasks/[taskId]/move` | POST | POST |
| `/api/workspaces/[tenantId]/crm/tasks/[taskId]/undo-completion` | POST | POST |
| `/api/workspaces/[tenantId]/crm/tasks/board` | GET | GET |
| `/api/workspaces/[tenantId]/crm/tasks/calendar` | GET | GET |
| `/api/workspaces/[tenantId]/crm/views` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/views/[viewId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/crm/webhooks` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/crm/webhooks/[endpointId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/crm/webhooks/[endpointId]/deliveries` | GET | GET |
| `/api/workspaces/[tenantId]/discover/listings` | GET | GET |
| `/api/workspaces/[tenantId]/discover/listings/[type]/[id]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/docs` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/[docId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/docs/[docId]/apply-template` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/attachments` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/[docId]/attachments/[fileId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/blog-copy` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/comments` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/[docId]/comments/[commentId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/duplicate` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/export` | GET | GET |
| `/api/workspaces/[tenantId]/docs/[docId]/favorite` | PUT, DELETE | PUT, DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/import` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/links` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/[docId]/links/[linkId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/links/search` | GET | GET |
| `/api/workspaces/[tenantId]/docs/[docId]/pages` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]` | GET, PATCH, DELETE | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/archive` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/duplicate` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/move` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/shares` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/shares/[userId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions` | GET | GET |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions/[versionId]` | GET | GET |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions/[versionId]/restore` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/protection` | PUT | PUT |
| `/api/workspaces/[tenantId]/docs/[docId]/public-link` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/shares` | POST | POST |
| `/api/workspaces/[tenantId]/docs/[docId]/shares/[userId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/docs/[docId]/sharing` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/docs/[docId]/typography` | POST | POST |
| `/api/workspaces/[tenantId]/docs/drive-import` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/folders` | POST | POST |
| `/api/workspaces/[tenantId]/docs/folders/[folderId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/docs/import` | POST | POST |
| `/api/workspaces/[tenantId]/docs/notifications` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/templates` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/docs/templates/[templateId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/events` | GET | GET |
| `/api/workspaces/[tenantId]/events/[eventId]` | GET, PUT, PATCH | GET, PUT, PATCH |
| `/api/workspaces/[tenantId]/events/[eventId]/calendar` | GET | GET |
| `/api/workspaces/[tenantId]/events/[eventId]/check-ins` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/events/[eventId]/check-ins/going` | POST | — |
| `/api/workspaces/[tenantId]/events/[eventId]/communities/[communityId]` | PUT, DELETE | PUT, DELETE |
| `/api/workspaces/[tenantId]/events/[eventId]/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/events/[eventId]/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/events/[eventId]/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/events/[eventId]/join` | POST | POST |
| `/api/workspaces/[tenantId]/events/[eventId]/pass` | GET | GET |
| `/api/workspaces/[tenantId]/events/[eventId]/public-page` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/events/[eventId]/roster` | GET | GET |
| `/api/workspaces/[tenantId]/events/[eventId]/rsvp` | PUT | PUT |
| `/api/workspaces/[tenantId]/events/[eventId]/series` | GET, POST, PUT, PATCH | GET, POST, PUT, PATCH |
| `/api/workspaces/[tenantId]/exports/[kind]` | GET | GET |
| `/api/workspaces/[tenantId]/files` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/files/[fileId]` | GET, DELETE | GET, DELETE |
| `/api/workspaces/[tenantId]/files/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/files/[fileId]/download` | GET | GET |
| `/api/workspaces/[tenantId]/files/[fileId]/picture` | GET | GET |
| `/api/workspaces/[tenantId]/first-steps` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/followup-cases` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/followup-cases/[caseId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/followup-cases/[caseId]/offers` | POST | POST |
| `/api/workspaces/[tenantId]/fundraising` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/gifts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/gifts/[entryId]` | POST | POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/pledges` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/pledges/[pledgeId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/giving/donor-year-export` | GET | GET |
| `/api/workspaces/[tenantId]/giving/donors/[contactId]/history` | GET | GET |
| `/api/workspaces/[tenantId]/giving/donors/[contactId]/statements/[year]` | GET | GET |
| `/api/workspaces/[tenantId]/giving/gifts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/giving/gifts/[entryId]/corrections` | POST | POST |
| `/api/workspaces/[tenantId]/giving/gifts/[entryId]/receipt` | GET | GET |
| `/api/workspaces/[tenantId]/giving/gifts/export` | GET | GET |
| `/api/workspaces/[tenantId]/giving/ledger` | GET | GET |
| `/api/workspaces/[tenantId]/giving/ledger/expenses` | POST | POST |
| `/api/workspaces/[tenantId]/giving/ledger/expenses/[expenseId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/giving/ledger/export` | GET | GET |
| `/api/workspaces/[tenantId]/giving/methods` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/giving/methods/[methodId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/giving/methods/order` | PUT | PUT |
| `/api/workspaces/[tenantId]/giving/receipt-settings` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/giving/recurrences` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/giving/recurrences/[recurrenceId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/giving/statements` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/giving/statements/review` | POST | POST |
| `/api/workspaces/[tenantId]/home` | GET | GET |
| `/api/workspaces/[tenantId]/home-layout` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/workspaces/[tenantId]/home-layout/favorites` | PUT | PUT |
| `/api/workspaces/[tenantId]/home-pins` | PUT, DELETE | PUT, DELETE |
| `/api/workspaces/[tenantId]/home/activity` | GET | GET |
| `/api/workspaces/[tenantId]/home/unread` | GET | GET |
| `/api/workspaces/[tenantId]/inquiries` | GET | GET |
| `/api/workspaces/[tenantId]/inquiries/[inquiryId]` | POST | POST |
| `/api/workspaces/[tenantId]/invitations` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/invitations/[invitationId]` | POST, DELETE | POST, DELETE |
| `/api/workspaces/[tenantId]/jobs` | GET | GET |
| `/api/workspaces/[tenantId]/jobs/[jobId]/replay` | POST | POST |
| `/api/workspaces/[tenantId]/leave` | POST | — |
| `/api/workspaces/[tenantId]/link-in-bio` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/link-in-bio/articles` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/banner/picture` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/choices` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/[fileId]/cover` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/handle` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/messages` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/messages/[messageId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/photo/picture` | GET | GET |
| `/api/workspaces/[tenantId]/link-in-bio/publication` | POST | POST |
| `/api/workspaces/[tenantId]/link-in-bio/visibility` | PUT | PUT |
| `/api/workspaces/[tenantId]/linked-drafts` | GET, POST, PATCH | GET, POST, PATCH |
| `/api/workspaces/[tenantId]/linked-projects/[kind]/[targetId]` | GET | GET |
| `/api/workspaces/[tenantId]/members` | PUT | PUT |
| `/api/workspaces/[tenantId]/members/[userId]` | DELETE | — |
| `/api/workspaces/[tenantId]/ministers` | GET | GET |
| `/api/workspaces/[tenantId]/ministers/[ministerId]` | GET | GET |
| `/api/workspaces/[tenantId]/ministers/[ministerId]/invitation` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/workspaces/[tenantId]/ministers/[ministerId]/photo` | GET | GET |
| `/api/workspaces/[tenantId]/ministers/[ministerId]/report` | POST | POST |
| `/api/workspaces/[tenantId]/ministers/[ministerId]/shortlist` | PUT | PUT |
| `/api/workspaces/[tenantId]/name` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/newsletter/analytics` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/analytics/[campaignId]` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/analytics/stats` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/audience/groups` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/audience/groups/[groupId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/newsletter/audience/lists` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/audience/lists/[listId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/newsletter/audience/lists/[listId]/people` | POST, DELETE | POST, DELETE |
| `/api/workspaces/[tenantId]/newsletter/audiences` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/automations` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/clicks` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/runs` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/runs/[runId]` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/brand-kit` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/newsletter/campaigns` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/cancel` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/delivery-status` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/duplicate` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/reschedule` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/review` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/schedule` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/send` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/send-test` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/test-sink` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/forms` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/archive` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/counts` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/qr` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/images` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/images/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/images/suggest` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/lists` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/lists/[listId]/subscribers` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/lists/[listId]/subscribers/[subscriberId]` | PUT | PUT |
| `/api/workspaces/[tenantId]/newsletter/mailing-address` | PUT | PUT |
| `/api/workspaces/[tenantId]/newsletter/recipient-estimate` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/segments` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/sender-domains` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]/reissue` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]/revoke` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]/verify` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/sender-identities` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/sender-identities/[identityId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/newsletter/sender-identities/[identityId]/test-code` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/sender-setup` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/settings` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/newsletter/signup-forms` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/signup-forms/[formId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/newsletter/subscribers` | POST | POST |
| `/api/workspaces/[tenantId]/newsletter/subscribers/[subscriberId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/newsletter/summary` | GET | GET |
| `/api/workspaces/[tenantId]/newsletter/templates` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/newsletter/templates/[templateId]` | GET, PATCH, DELETE | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/notifications` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/notifications/kinds` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/notifications/preferences` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/office` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/office/bookmarks` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/office/bookmarks/[bookmarkId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/office/browser-notice` | POST | POST |
| `/api/workspaces/[tenantId]/ownership-transfer` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/ownership-transfer/notifications` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/payments` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/payments/ledger` | GET | GET |
| `/api/workspaces/[tenantId]/people-features` | GET, PATCH | PATCH |
| `/api/workspaces/[tenantId]/plan` | GET | GET |
| `/api/workspaces/[tenantId]/plan-wish` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/profile` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/profile/images/[field]` | GET | GET |
| `/api/workspaces/[tenantId]/reading-plans` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/reading-plans/[planId]` | PUT, PATCH, DELETE | PUT, PATCH, DELETE |
| `/api/workspaces/[tenantId]/reading-plans/[planId]/cover` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/reading-plans/[planId]/cover/uploads` | POST | POST |
| `/api/workspaces/[tenantId]/reading-plans/[planId]/cover/uploads/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/rights-requests` | GET, POST, PATCH | GET, POST, PATCH |
| `/api/workspaces/[tenantId]/rights-requests/[requestId]/export` | POST | POST |
| `/api/workspaces/[tenantId]/search` | GET | GET |
| `/api/workspaces/[tenantId]/service-orders` | POST | POST |
| `/api/workspaces/[tenantId]/service-orders/[orderId]` | DELETE | DELETE |
| `/api/workspaces/[tenantId]/services` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/services/[serviceId]` | GET, PUT, DELETE | GET, PUT, DELETE |
| `/api/workspaces/[tenantId]/services/[serviceId]/event` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/services/[serviceId]/share` | POST | POST |
| `/api/workspaces/[tenantId]/social/ads/[...path]` | GET, POST, PATCH, DELETE | GET, POST, PATCH, DELETE |
| `/api/workspaces/[tenantId]/social/analytics` | GET | GET |
| `/api/workspaces/[tenantId]/social/analytics/posts/[postId]` | GET | GET |
| `/api/workspaces/[tenantId]/social/approvals` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/approvals/[approvalId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/social/approvals/notices` | GET | GET |
| `/api/workspaces/[tenantId]/social/approvals/notices/[noticeId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/social/approvals/settings` | GET, PUT | GET, PUT |
| `/api/workspaces/[tenantId]/social/approvals/waiting` | GET | GET |
| `/api/workspaces/[tenantId]/social/auto-dm` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/auto-dm/[ruleId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/social/auto-dm/preview` | POST | POST |
| `/api/workspaces/[tenantId]/social/calendar-feed` | GET, POST, DELETE | GET, POST, DELETE |
| `/api/workspaces/[tenantId]/social/connections` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/connections/[connectionId]` | GET, PATCH, DELETE | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/social/drafts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/drafts/[draftId]` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/social/drafts/[draftId]/files` | GET | GET |
| `/api/workspaces/[tenantId]/social/drafts/preview` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/accounts/[connectionId]/hours` | GET, PATCH | GET, PATCH |
| `/api/workspaces/[tenantId]/social/inbox/bulk` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/conversation` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/follow-up` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/notes` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/replies` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/replies/[replyId]` | GET | GET |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/reply-eligibility` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/labels` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/metadata` | POST | POST |
| `/api/workspaces/[tenantId]/social/inbox/saved-replies` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/inbox/sidebar` | GET | GET |
| `/api/workspaces/[tenantId]/social/media` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/media/[fileId]/confirm` | POST | POST |
| `/api/workspaces/[tenantId]/social/media/[fileId]/parts` | POST | POST |
| `/api/workspaces/[tenantId]/social/planner` | GET | GET |
| `/api/workspaces/[tenantId]/social/posts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/posts/[postId]` | GET, PATCH, DELETE | GET, PATCH, DELETE |
| `/api/workspaces/[tenantId]/social/publishing-status` | GET | GET |
| `/api/workspaces/[tenantId]/social/schedules` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/schedules/[scheduleId]` | PATCH, DELETE | PATCH, DELETE |
| `/api/workspaces/[tenantId]/social/schedules/[scheduleId]/queue` | GET | GET |
| `/api/workspaces/[tenantId]/social/summary` | GET | GET |
| `/api/workspaces/[tenantId]/time-zone` | PATCH | PATCH |
| `/api/workspaces/[tenantId]/volunteers` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/volunteers/invitations` | GET, POST, PUT | GET, POST, PUT |
| `/api/workspaces/[tenantId]/volunteers/notifications` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/webhook-events` | GET | GET |

## Not covered

These methods follow the authorization contract listed in the table. The inventory and applicable Origin requirements still apply.

| Route | Methods | Reason |
| --- | --- | --- |
| `/api/account/email` | POST, PUT | The signed-in person's own address; fresh sign-in, a code to the new address. [Integration cases](../../tests/integration/account-email.test.ts) |
| `/api/account/export-allowance` | GET | The signed-in person's own count of downloads; no ministry is read. [Integration cases](../../tests/integration/export-limit.test.ts) |
| `/api/account/legal` | POST | The signed-in person's own agreement to the legal texts, written only for oneself and off with its switch. [Integration cases](../../tests/integration/legal-acceptance.test.ts) |
| `/api/account/ministry-address` | GET | The signed-in person asks whether a public address is free for a ministry they are about to create; a yes or no, never who has it; rate limited; no ministry role applies. |
| `/api/account/photo` | PUT, DELETE | The signed-in person's own photo only. [Integration cases](../../tests/integration/account-photo.test.ts) |
| `/api/account/photo/[userId]` | GET | Served to the person and to people who share a ministry or community. [Integration cases](../../tests/integration/account-photo.test.ts) |
| `/api/public/booking/[token]` | GET | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/public/booking/[token]/calendar` | GET | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/public/booking/[token]/cancel` | POST | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/public/booking/[token]/join` | GET, POST | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/public/booking/[token]/move` | POST | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/public/booking/[token]/slots` | GET | The signed link of one booking (no account); a wrong, old or finished link is "not available". [Integration cases](../../tests/integration/booking.test.ts) |
| `/api/auth/[...all]` | GET, POST | Better Auth endpoint, session and origin policy |
| `/api/bible/books` | GET | Public, published Bible text only |
| `/api/bible/chapter` | GET | Public, published Bible text only |
| `/api/bible/search` | GET | Public, published Bible text only |
| `/api/bible/verses` | GET | Public, published Bible text only |
| `/api/bible/versions` | GET | Public, published Bible text only |
| `/api/campaign-invitations/accept` | POST | Recipient-bound invitation token |
| `/api/catalog/[slug]` | GET | Public listing visibility and the signed-in learner's access |
| `/api/catalog/[slug]/author-photo` | GET | Public listing visibility and the author's own yes to being shown |
| `/api/catalog/[slug]/content` | GET | Learner enrolment and item availability |
| `/api/catalog/[slug]/cover` | GET | Public listing visibility and private-item access |
| `/api/catalog/[slug]/enrolment` | POST, DELETE | Learner account and item availability; DELETE ends only the caller's own enrolment |
| `/api/catalog/[slug]/lessons/[lessonId]/attachments/[fileId]` | GET | Learner enrolment and attachment to the requested lesson |
| `/api/catalog/[slug]/lessons/[lessonId]/note` | PUT | Learner enrolment and ownership of the note |
| `/api/catalog/[slug]/lessons/[lessonId]/progress` | PUT | Learner enrolment and ownership of the progress record |
| `/api/catalog/[slug]/more` | GET | Public creator listings |
| `/api/catalog/[slug]/photo` | GET | Public landing photo visibility |
| `/api/catalog/[slug]/resources` | GET | Learner enrolment and item availability |
| `/api/catalog/[slug]/review` | PUT | Learner eligibility and ownership of the review |
| `/api/catalog/[slug]/sample/[page]` | GET | Public "Look inside" picture of a published product |
| `/api/communities/[slug]/count` | POST | Public anonymous visit beacon; hard-off and answers the same 204 |
| `/api/communities/[slug]/harvest-report` | POST | Public anonymous page report with its own Origin, size and rate limits |
| `/api/communities/email-feedback` | POST | Signed provider callback |
| `/api/communities/unsubscribe` | POST | Signed unsubscribe token |
| `/api/connect/invitations/claim` | POST | Recipient-bound invitation token and account continuation |
| `/api/connect/invitations/continuation` | GET | Recipient-bound invitation token and account continuation |
| `/api/connect/invitations/prepare` | POST | Recipient-bound invitation token and account continuation |
| `/api/connect/rights` | POST | Signed subject capability |
| `/api/discover` | GET | Public discovery |
| `/api/discover/listings` | GET | Public discovery |
| `/api/f/[slug]` | GET | Public hosted form (published only) |
| `/api/f/[slug]/submit` | POST | Public hosted form submission |
| `/api/feeds/communities/[file]` | GET | Private calendar addressed by a revocable bearer token |
| `/api/feeds/social/[file]` | GET | Public feed file |
| `/api/files/public/[tenantId]/[fileId]` | GET | Public file visibility |
| `/api/files/scan-answer` | POST | Signed virus scanner answer, checked over the exact body |
| `/api/health` | GET | Public, no sign-in: answers only whether the app reaches its database |
| `/api/help/issues` | GET | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/issues/[issueId]/me-too` | PUT, DELETE | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/news` | GET | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/pictures/[pictureId]` | GET | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/reports` | GET, POST | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/reports/[reportId]` | GET, POST | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/help/reports/[reportId]/pictures` | POST | The signed-in person's own Help rows only; no ministry role applies. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/integrations/ads/webhook/[provider]` | POST | Signed provider callback |
| `/api/integrations/blog/image/[id]` | GET, HEAD | Published image visibility |
| `/api/integrations/social/posting-media/[token]` | GET, HEAD | Signed provider media URL |
| `/api/integrations/social/webhook/[provider]` | POST | Signed provider callback |
| `/api/integrations/webhook/[provider]` | POST | Signed provider callback |
| `/api/newsletter/callback` | POST | Signed provider callback |
| `/api/newsletter/confirm` | POST | Signed confirmation token |
| `/api/newsletter/confirmation-sink` | GET | Synthetic confirmation mailbox |
| `/api/newsletter/link` | GET, HEAD | Signed click-tracking token |
| `/api/newsletter/signup` | GET, POST | Public newsletter intake |
| `/api/newsletter/unsubscribe` | GET, POST | Signed unsubscribe token |
| `/api/payments/stripe/connect-webhook` | POST | Signed provider callback |
| `/api/platform/church-referrals` | GET, PATCH | Platform staff and platform-scoped authorization |
| `/api/platform/churches/[tenantId]/decision` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/churches/[tenantId]/verification` | PUT | Platform staff and platform-scoped authorization |
| `/api/platform/churches/queue` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/help/messages/[messageId]` | DELETE | Harvest staff only, checked in the route and again in the database. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/platform/help/pictures/[pictureId]` | GET, DELETE | Harvest staff only, checked in the route and again in the database. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/platform/help/published` | GET, PUT | Harvest staff only, checked in the route and again in the database. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/platform/help/reports` | GET | Harvest staff only, checked in the route and again in the database. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/platform/help/reports/[reportId]` | GET, POST | Harvest staff only, checked in the route and again in the database. [Integration cases](../../tests/integration/help.test.ts) |
| `/api/platform/inquiries/[inquiryId]/resolution` | PUT | Platform staff and platform-scoped authorization |
| `/api/platform/inquiries/reports` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/join` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/ministers/[ministerId]/suspension` | PUT | Platform staff and platform-scoped authorization |
| `/api/platform/ministers/reports` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/ministries/search` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/communities/appeals/[id]/decline` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/communities/reports` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/communities/reports/[id]/resolve` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/communities/takedowns` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/discover/ministries/[tenantId]/standing` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/discover/queue` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/discover/reports` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/discover/reports/[id]/resolve` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/discover/reviews/[id]/decision` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/giving/ministries/[tenantId]/standing` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/giving/reports` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/giving/reports/[id]/resolve` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/reading-plans` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/reading-plans/[planId]/decision` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/second-check` | GET, POST | Platform staff and platform-scoped authorization |
| `/api/platform/team` | GET | Platform staff and platform-scoped authorization |
| `/api/platform/team/invitations` | POST | Platform staff and platform-scoped authorization |
| `/api/platform/team/invitations/[invitationId]` | DELETE | Platform staff and platform-scoped authorization |
| `/api/platform/team/members/[userId]` | PATCH, DELETE | Platform staff and platform-scoped authorization |
| `/api/platform/team/members/[userId]/reset` | POST | Platform staff and platform-scoped authorization |
| `/api/public/blog/[handle]/[slug]/heart` | PUT, DELETE | Any signed-in reader's own heart on a published article; no ministry role applies. [Integration cases](../../tests/integration/blog-hearts.test.ts) |
| `/api/public/churches` | GET | Public publication or intake contract |
| `/api/public/churches/[tenantId]` | GET | Public publication or intake contract |
| `/api/public/churches/map` | POST | Public publication or intake contract |
| `/api/public/churches/nearby` | POST | Public publication or intake contract |
| `/api/public/connect/[kind]/[code]/course` | POST | Public publication or intake contract |
| `/api/public/connect/[kind]/[code]/responses` | POST | Public publication or intake contract |
| `/api/public/connect/invitations` | POST | Public publication or intake contract |
| `/api/public/connect/rights` | POST | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/authors/[authorId]` | GET | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/catalog` | GET | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/page` | GET | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/payments/checkout` | POST | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/profile` | GET | Public publication or intake contract |
| `/api/public/ministries/[tenantId]/profile/images/[field]` | GET | Public publication or intake contract |
| `/api/qa/otp` | GET | Synthetic preview or test-secret authorization |
| `/api/qa/sign-in` | GET, POST | Synthetic preview or test-secret authorization |
| `/api/reading-plans` | GET | Public approved reading plans; no session. [Integration cases](../../tests/integration/reading-plans.test.ts) |
| `/api/reading-plans/[planId]` | GET | Public approved reading plan; no session. [Integration cases](../../tests/integration/reading-plans.test.ts) |
| `/api/reading-plans/[planId]/cover` | GET | A redirect to the approved cover; no session. With `draft=1`, the ministry's and Harvest staff only. [Integration cases](../../tests/integration/reading-plans.test.ts) |
| `/api/trips/[ministryId]/[campaignId]/photos` | GET, POST | Only a person on that trip's team, and only their own photos. [Integration cases](../../tests/integration/blog-team.test.ts) |
| `/api/trips/[ministryId]/[campaignId]/photos/[photoId]` | GET, DELETE | Only a person on that trip's team, and only their own photos. [Integration cases](../../tests/integration/blog-team.test.ts) |
| `/api/vitals` | POST | Anonymous speed reports (route pattern, device class, app version); off unless HARVEST_WEB_VITALS=enabled, same-origin rule and 8 kB limit |
| `/api/workspace-invitations/accept` | POST | Recipient-bound invitation token |
| `/api/workspace-invitations/decline` | POST | Recipient-bound invitation token |
| `/api/workspace-invitations/preview` | POST | Recipient-bound invitation token |
| `/api/workspaces/[tenantId]/assistant/conversations` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/messages` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/cancel` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/events` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/start` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/assistant/usage` | OPTIONS | CORS preflight follows the Origin and Allow policy |
| `/api/workspaces/[tenantId]/events/[eventId]/check-ins/going` | POST | "Mark as going" at the door: the same people who may check in, only inside the check-in window, off with check-ins. [Integration cases](../../tests/integration/event-checkins.test.ts) |
| `/api/workspaces/[tenantId]/leave` | POST | Own membership only; the last owner is refused. [Integration cases](../../tests/integration/member-remove-leave.test.ts) |
| `/api/workspaces/[tenantId]/members/[userId]` | DELETE | Owner or admin removal with owner and admin guards. [Integration cases](../../tests/integration/member-remove-leave.test.ts) |
| `/api/workspaces/[tenantId]/people-features` | GET | Which optional parts of People are on; only those who manage members may read it. [Integration cases](../../tests/integration/people-features-read.test.ts) |

### Ministry details under the existing profile methods

GET with `?details=1` and PUT with `{version, details}` require bio:manage (owners, admins and Website manage). Only owners can supply email or phone, including clearing a value or changing either switch. The existing profile reader still supports members. [Role cases](../../tests/helpers/role-matrix/workspace.ts) and [contact boundaries](../../tests/integration/ministry-profile.test.ts) cover these methods. Public address redirects and rewrites add no API methods.

### Public ministry addresses

The existing 797 API methods include 702 covered by the role matrix and 95 exclusions. The profile requests above reuse two covered methods. The [public route cases](../../tests/integration/launch-gate-roles-ministry-address.test.ts) run separately from the API inventory. They cover two additions and the existing RSVP PUT.

| Public address | Method | Signed out | Signed in, including non-members |
| --- | --- | --- | --- |
| `/creators/[tenantId]` via `/creator-address/[tenantId]` | GET | Published handle or catalog | Same public result |
| `/@handle/events/[slug]/rsvp` | POST, PUT | 401 | Missing or unlisted event returns 404. Listed events use the existing RSVP rules. |

The GET pages at `/@handle`, `/@handle/ministry`, `/@handle/give` and `/@handle/events/[slug]` share the existing published-only handlers. Legacy `/l/handle` links redirect with 301. Submit writes directly to the canonical address.
