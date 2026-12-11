# Launch gate — roles

Gate stays off. The matrix exercises real Next route handlers, Better Auth session cookies, ministry memberships and PostgreSQL RLS with a restricted migration owner. Mail is mocked, and the fixture refuses outbound network requests.

Every exercised method runs with owner, admin, member, viewer, a collaborator with no grant, a collaborator at each individual feature's view and manage levels, a signed-in non-member, a signed-out caller and an owner of a different ministry. Unless a matching grant is listed, collaborators receive the denied result. Signed-out requests to these enabled routes receive 401. The route inventory below includes explicit Next handlers. Next's implicit HEAD and OPTIONS follow framework dispatch, and the auth catch-all has its own endpoint allowlist.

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
- **Gate evidence is incomplete.** Pending entries have route-inventory and applicable Origin checks only. They still need method-specific operation fixtures and role assertions. Public capabilities, account ownership, community membership, platform staff, billing and signed callbacks also need actors with their own credentials or relationships. A ministry role alone cannot establish their allowed result.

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

| Route | Exported methods | Methods covered by the role matrix |
| --- | --- | --- |
| `/api/account/community-appeals` | POST | Pending |
| `/api/account/community-applications/[applicationId]` | PATCH | Pending |
| `/api/account/data` | POST | Pending |
| `/api/account/delete` | GET, POST | Pending |
| `/api/account/donation-receipts` | GET | Pending |
| `/api/account/donation-receipts/[receiptId]/manage` | POST | Pending |
| `/api/account/onboarding` | POST | Pending |
| `/api/account/profile` | GET, PUT | Pending |
| `/api/auth/[...all]` | GET, POST | Pending |
| `/api/campaign-invitations/accept` | POST | Pending |
| `/api/catalog/[slug]` | GET | Pending |
| `/api/catalog/[slug]/content` | GET | Pending |
| `/api/catalog/[slug]/cover` | GET | Pending |
| `/api/catalog/[slug]/enrolment` | POST | Pending |
| `/api/catalog/[slug]/files/[fileId]` | GET | Pending |
| `/api/catalog/[slug]/lessons/[lessonId]/attachments/[fileId]` | GET | Pending |
| `/api/catalog/[slug]/lessons/[lessonId]/note` | PUT | Pending |
| `/api/catalog/[slug]/lessons/[lessonId]/progress` | PUT | Pending |
| `/api/catalog/[slug]/more` | GET | Pending |
| `/api/catalog/[slug]/photo` | GET | Pending |
| `/api/catalog/[slug]/resources` | GET | Pending |
| `/api/catalog/[slug]/review` | PUT | Pending |
| `/api/church-referrals` | POST | Pending |
| `/api/communities/[slug]/chat/channels` | GET, POST | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]` | PUT, DELETE | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]/members` | PUT | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]/messages` | GET, POST | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]/mute` | PUT | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]/read` | PUT | Pending |
| `/api/communities/[slug]/chat/channels/[channelId]/selection` | GET | Pending |
| `/api/communities/[slug]/chat/channels/reorder` | PUT | Pending |
| `/api/communities/[slug]/chat/dms` | GET, POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/block` | POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/hide` | POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/messages` | GET, POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/mute` | POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/read` | PUT | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/report` | POST | Pending |
| `/api/communities/[slug]/chat/dms/[conversationId]/unblock` | POST | Pending |
| `/api/communities/[slug]/chat/dms/blocks` | POST, DELETE | Pending |
| `/api/communities/[slug]/chat/dms/messages/[messageId]` | PATCH, DELETE | Pending |
| `/api/communities/[slug]/chat/dms/messages/[messageId]/restore` | POST | Pending |
| `/api/communities/[slug]/chat/dms/people` | GET | Pending |
| `/api/communities/[slug]/chat/dms/preferences` | PUT | Pending |
| `/api/communities/[slug]/chat/dms/reports` | GET, POST | Pending |
| `/api/communities/[slug]/chat/dms/reports/[reportId]/decide` | POST | Pending |
| `/api/communities/[slug]/chat/dms/reports/[reportId]/evidence` | POST | Pending |
| `/api/communities/[slug]/chat/messages/[messageId]` | PATCH, DELETE | Pending |
| `/api/communities/[slug]/chat/messages/[messageId]/moderate` | POST | Pending |
| `/api/communities/[slug]/chat/messages/[messageId]/reactions` | POST | Pending |
| `/api/communities/[slug]/chat/messages/[messageId]/restore` | POST | Pending |
| `/api/communities/[slug]/chat/moderation/held` | GET | Pending |
| `/api/communities/[slug]/chat/reports` | GET, POST | Pending |
| `/api/communities/[slug]/chat/reports/[reportId]/decide` | POST | Pending |
| `/api/communities/[slug]/chat/settings` | GET, PUT | Pending |
| `/api/communities/[slug]/chat/state` | GET | Pending |
| `/api/communities/[slug]/classroom` | GET | Pending |
| `/api/communities/[slug]/comments/[commentId]` | PATCH, DELETE | Pending |
| `/api/communities/[slug]/count` | POST | Pending |
| `/api/communities/[slug]/events/[eventId]/replay` | GET, PUT | Pending |
| `/api/communities/[slug]/files` | POST | Pending |
| `/api/communities/[slug]/files/[fileId]` | GET | Pending |
| `/api/communities/[slug]/files/[fileId]/confirm` | POST | Pending |
| `/api/communities/[slug]/harvest-report` | POST | Pending |
| `/api/communities/[slug]/harvest-reports` | POST | Pending |
| `/api/communities/[slug]/join` | POST | Pending |
| `/api/communities/[slug]/join-answers` | GET | Pending |
| `/api/communities/[slug]/leave` | POST | Pending |
| `/api/communities/[slug]/likes` | POST | Pending |
| `/api/communities/[slug]/live` | GET, POST | Pending |
| `/api/communities/[slug]/live/[eventId]` | GET, PUT | Pending |
| `/api/communities/[slug]/live/[eventId]/comments` | GET, POST | Pending |
| `/api/communities/[slug]/live/[eventId]/comments/[commentId]/moderation` | POST | Pending |
| `/api/communities/[slug]/live/[eventId]/comments/[commentId]/report` | POST | Pending |
| `/api/communities/[slug]/live/[eventId]/comments/moderation` | GET | Pending |
| `/api/communities/[slug]/live/[eventId]/donation-link` | GET, PUT | Pending |
| `/api/communities/[slug]/live/[eventId]/heartbeat` | POST | Pending |
| `/api/communities/[slug]/live/[eventId]/notes` | GET | Pending |
| `/api/communities/[slug]/live/[eventId]/notes/manage` | GET, POST | Pending |
| `/api/communities/[slug]/live/[eventId]/prayer` | GET, POST | Pending |
| `/api/communities/[slug]/live/[eventId]/prayer/review` | GET | Pending |
| `/api/communities/[slug]/live/[eventId]/prayer/review/[requestId]` | PATCH | Pending |
| `/api/communities/[slug]/live/control-room` | GET | Pending |
| `/api/communities/[slug]/live/control-room/[eventId]` | GET, POST | Pending |
| `/api/communities/[slug]/members/[userId]` | GET | Pending |
| `/api/communities/[slug]/moderation` | POST | Pending |
| `/api/communities/[slug]/moderation/appeals` | GET, POST | Pending |
| `/api/communities/[slug]/moderation/held` | GET, POST | Pending |
| `/api/communities/[slug]/moderation/history` | GET | Pending |
| `/api/communities/[slug]/moderation/members` | GET, POST | Pending |
| `/api/communities/[slug]/moderation/reports` | GET | Pending |
| `/api/communities/[slug]/moderation/reports/[reportId]` | POST | Pending |
| `/api/communities/[slug]/moderation/revisions` | GET | Pending |
| `/api/communities/[slug]/moderation/warnings` | POST | Pending |
| `/api/communities/[slug]/notifications` | GET | Pending |
| `/api/communities/[slug]/notifications/email` | PUT | Pending |
| `/api/communities/[slug]/notifications/preferences` | PUT | Pending |
| `/api/communities/[slug]/notifications/read` | POST | Pending |
| `/api/communities/[slug]/notifications/welcome/dismiss` | POST | Pending |
| `/api/communities/[slug]/posts` | POST | Pending |
| `/api/communities/[slug]/posts/[postId]` | PATCH, DELETE | Pending |
| `/api/communities/[slug]/posts/[postId]/comments` | POST | Pending |
| `/api/communities/[slug]/posts/linkable-items` | GET | Pending |
| `/api/communities/[slug]/presence` | GET, POST | Pending |
| `/api/communities/[slug]/profile` | GET, PUT, DELETE | Pending |
| `/api/communities/[slug]/profile/withdraw` | POST | Pending |
| `/api/communities/[slug]/reports` | POST | Pending |
| `/api/communities/[slug]/warnings/[warningId]` | POST | Pending |
| `/api/communities/[slug]/welcome` | GET | Pending |
| `/api/communities/email-feedback` | POST | Pending |
| `/api/communities/unsubscribe` | POST | Pending |
| `/api/connect/invitations/claim` | POST | Pending |
| `/api/connect/invitations/continuation` | GET | Pending |
| `/api/connect/invitations/prepare` | POST | Pending |
| `/api/connect/rights` | POST | Pending |
| `/api/discover` | GET | Pending |
| `/api/discover/listings` | GET | Pending |
| `/api/discover/reports` | POST | Pending |
| `/api/discover/saves` | POST, DELETE | Pending |
| `/api/feeds/social/[file]` | GET | Pending |
| `/api/files/public/[tenantId]/[fileId]` | GET | Pending |
| `/api/integrations/ads/webhook/[provider]` | POST | Pending |
| `/api/integrations/blog/image/[id]` | GET, HEAD | Pending |
| `/api/integrations/social/posting-media/[token]` | GET, HEAD | Pending |
| `/api/integrations/social/webhook/[provider]` | POST | Pending |
| `/api/integrations/webhook/[provider]` | POST | Pending |
| `/api/newsletter/callback` | POST | Pending |
| `/api/newsletter/confirm` | POST | Pending |
| `/api/newsletter/confirmation-sink` | GET | Pending |
| `/api/newsletter/link` | GET, HEAD | Pending |
| `/api/newsletter/signup` | GET, POST | Pending |
| `/api/newsletter/unsubscribe` | GET, POST | Pending |
| `/api/payments/stripe/connect-webhook` | POST | Pending |
| `/api/platform/church-referrals` | GET, PATCH | Pending |
| `/api/platform/churches/[tenantId]/verification` | PUT | Pending |
| `/api/platform/churches/queue` | GET | Pending |
| `/api/platform/communities/appeals/[id]/decline` | POST | Pending |
| `/api/platform/communities/reports` | GET | Pending |
| `/api/platform/communities/reports/[id]/resolve` | POST | Pending |
| `/api/platform/communities/takedowns` | POST | Pending |
| `/api/platform/discover/ministries/[tenantId]/standing` | POST | Pending |
| `/api/platform/discover/queue` | GET | Pending |
| `/api/platform/discover/reports` | GET | Pending |
| `/api/platform/discover/reports/[id]/resolve` | POST | Pending |
| `/api/platform/discover/reviews/[id]/decision` | POST | Pending |
| `/api/platform/giving/ministries/[tenantId]/standing` | POST | Pending |
| `/api/platform/giving/reports` | GET | Pending |
| `/api/platform/giving/reports/[id]/resolve` | POST | Pending |
| `/api/profile` | GET, PATCH | GET, PATCH |
| `/api/public/churches` | GET | Pending |
| `/api/public/connect/[kind]/[code]/course` | POST | Pending |
| `/api/public/connect/[kind]/[code]/responses` | POST | Pending |
| `/api/public/connect/invitations` | POST | Pending |
| `/api/public/connect/rights` | POST | Pending |
| `/api/public/ministries/[tenantId]/authors/[authorId]` | GET | Pending |
| `/api/public/ministries/[tenantId]/catalog` | GET | Pending |
| `/api/public/ministries/[tenantId]/page` | GET | Pending |
| `/api/public/ministries/[tenantId]/payments/checkout` | POST | Pending |
| `/api/public/ministries/[tenantId]/profile` | GET | Pending |
| `/api/public/ministries/[tenantId]/profile/images/[field]` | GET | Pending |
| `/api/qa/otp` | GET | Pending |
| `/api/qa/sign-in` | GET, POST | Pending |
| `/api/workspace-invitations/accept` | POST | Pending |
| `/api/workspaces` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/access` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/appearance` | PATCH | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations` | GET, POST, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]` | GET, PATCH, DELETE, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/messages` | POST, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/cancel` | POST, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/events` | GET, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/conversations/[conversationId]/runs/[runId]/start` | POST, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/assistant/usage` | GET, OPTIONS | Pending |
| `/api/workspaces/[tenantId]/audience` | PATCH | Pending |
| `/api/workspaces/[tenantId]/blog` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/blog/destinations` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/blog/destinations/[connectionId]` | POST | Pending |
| `/api/workspaces/[tenantId]/blog/planner` | GET | Pending |
| `/api/workspaces/[tenantId]/blog/posts` | POST | Pending |
| `/api/workspaces/[tenantId]/blog/posts/[postId]` | GET, PUT, DELETE | Pending |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/destinations` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/slug` | GET | Pending |
| `/api/workspaces/[tenantId]/blog/posts/[postId]/state` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]` | GET | GET |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/milestones` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/milestones/[milestoneId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/tasks` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/boards/tasks/[taskId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/expenses` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/expenses/[expenseId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/lines` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/budget/lines/[lineId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/checklist` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect-metrics` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/forms` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/actions` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/export` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/landing` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/links/[linkId]/landing/publish` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/responses` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/connect/responses/assisted/[kind]/[code]` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/cover` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/events` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/follow-up` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/overview` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/status` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/[campaignId]/summary` | GET | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/discard` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/finish` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/invitations` | POST | Pending |
| `/api/workspaces/[tenantId]/campaigns/drafts/[draftId]/invitations/[invitationId]/revoke` | POST | Pending |
| `/api/workspaces/[tenantId]/catalog` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/catalog/[itemId]` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/cover` | GET | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/landing` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/landing/reviews/[userId]` | PUT | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/progress` | GET | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/publication` | PUT | Pending |
| `/api/workspaces/[tenantId]/catalog/[itemId]/state` | PUT | Pending |
| `/api/workspaces/[tenantId]/catalog/analytics` | GET | Pending |
| `/api/workspaces/[tenantId]/catalog/your-access` | GET | Pending |
| `/api/workspaces/[tenantId]/church-directory` | PUT | Pending |
| `/api/workspaces/[tenantId]/church-network` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/church-network/[linkId]` | GET, PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/church-referrals` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/church-referrals/[referralId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/church-referrals/liaisons` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/church-referrals/notices` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/communities` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/communities/[communityId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/applications` | GET | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/applications/[applicationId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/catalog` | PUT | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/catalog/[itemId]` | PUT, DELETE | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/categories` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/categories/[categoryId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/invites` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/invites/[inviteId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture` | GET | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/picture/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/points` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/publish` | POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/review-request` | POST | Pending |
| `/api/workspaces/[tenantId]/communities/[communityId]/stats` | GET | Pending |
| `/api/workspaces/[tenantId]/communities/email-suppressions` | GET, DELETE | Pending |
| `/api/workspaces/[tenantId]/companies` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/companies/[companyId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/companies/[companyId]/activity` | GET | Pending |
| `/api/workspaces/[tenantId]/companies/[companyId]/fields` | PATCH | Pending |
| `/api/workspaces/[tenantId]/companies/[companyId]/timeline` | GET | Pending |
| `/api/workspaces/[tenantId]/connect/contact-decrypt-audit` | GET | Pending |
| `/api/workspaces/[tenantId]/connect/links` | GET | Pending |
| `/api/workspaces/[tenantId]/connect/responses` | GET | Pending |
| `/api/workspaces/[tenantId]/connect/settings` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/contacts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/contacts/[contactId]` | GET, PATCH | GET |
| `/api/workspaces/[tenantId]/contacts/[contactId]/activity` | GET | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/companies` | POST | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/companies/[companyId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/consents` | POST | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/erase` | POST | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/fields` | PATCH | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/merge` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/restriction` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/star` | PUT | Pending |
| `/api/workspaces/[tenantId]/contacts/[contactId]/timeline` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/associations` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/deals` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]/move` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/deals/[dealId]/timeline` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/diagnostics` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/export` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/export/count` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/fields` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/fields/[fieldId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/forms` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/forms/[formId]` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/duplicate` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/publication` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/forms/[formId]/responses` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/forms/responses/purge` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/imports` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/imports/[importId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/commit` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/preview` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/report` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/imports/[importId]/rollback` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/inactive-contacts` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/notes` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/notes/[noteId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/notifications` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/notifications/preferences` | PUT | Pending |
| `/api/workspaces/[tenantId]/crm/notifications/unread-count` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/pipelines` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/pipelines/[pipelineId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/pipelines/[pipelineId]/stages` | POST, PUT | Pending |
| `/api/workspaces/[tenantId]/crm/reports` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/reports/export` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/sources/options` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/stages/[stageId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/task-projects` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/task-projects/[projectId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/tasks` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/tasks/[taskId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/crm/tasks/[taskId]/move` | POST | Pending |
| `/api/workspaces/[tenantId]/crm/tasks/board` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/tasks/calendar` | GET | Pending |
| `/api/workspaces/[tenantId]/crm/views` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/views/[viewId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/crm/webhooks` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/crm/webhooks/[endpointId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/crm/webhooks/[endpointId]/deliveries` | GET | Pending |
| `/api/workspaces/[tenantId]/discover/listings` | GET | Pending |
| `/api/workspaces/[tenantId]/discover/listings/[type]/[id]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/docs` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/apply-template` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/attachments` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/attachments/[fileId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/blog-copy` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/comments` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/comments/[commentId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/duplicate` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/export` | GET | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/favorite` | PUT, DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/import` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/links` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/links/[linkId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/links/search` | GET | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]` | GET, PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/archive` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/duplicate` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/move` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/shares` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/shares/[userId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions` | GET | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions/[versionId]` | GET | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/pages/[pageId]/versions/[versionId]/restore` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/protection` | PUT | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/public-link` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/shares` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/shares/[userId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/sharing` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/docs/[docId]/typography` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/drive-import` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/folders` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/folders/[folderId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/docs/import` | POST | Pending |
| `/api/workspaces/[tenantId]/docs/notifications` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/templates` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/docs/templates/[templateId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/events` | GET | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]` | GET, PUT, PATCH | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/calendar` | GET | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/check-ins` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/communities/[communityId]` | PUT, DELETE | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/join` | POST | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/pass` | GET | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/roster` | GET | Pending |
| `/api/workspaces/[tenantId]/events/[eventId]/rsvp` | PUT | Pending |
| `/api/workspaces/[tenantId]/files` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/files/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/files/[fileId]/download` | GET | Pending |
| `/api/workspaces/[tenantId]/followup-cases` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/followup-cases/[caseId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/fundraising` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/gifts` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/gifts/[entryId]` | POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/page/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/pledges` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/fundraising/[fundraisingId]/pledges/[pledgeId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/giving/donors/[contactId]/history` | GET | GET |
| `/api/workspaces/[tenantId]/giving/donors/[contactId]/statements/[year]` | GET | Pending |
| `/api/workspaces/[tenantId]/giving/gifts` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/giving/gifts/[entryId]/corrections` | POST | Pending |
| `/api/workspaces/[tenantId]/giving/gifts/[entryId]/receipt` | GET | Pending |
| `/api/workspaces/[tenantId]/giving/ledger` | GET | GET |
| `/api/workspaces/[tenantId]/giving/ledger/expenses` | POST | Pending |
| `/api/workspaces/[tenantId]/giving/ledger/expenses/[expenseId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/giving/ledger/export` | GET | Pending |
| `/api/workspaces/[tenantId]/giving/methods` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/giving/methods/[methodId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/giving/methods/order` | PUT | Pending |
| `/api/workspaces/[tenantId]/giving/receipt-settings` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/giving/recurrences` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/giving/recurrences/[recurrenceId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/giving/statements` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/giving/statements/review` | POST | Pending |
| `/api/workspaces/[tenantId]/home` | GET | Pending |
| `/api/workspaces/[tenantId]/home/activity` | GET | Pending |
| `/api/workspaces/[tenantId]/invitations` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/invitations/[invitationId]` | POST, DELETE | Pending |
| `/api/workspaces/[tenantId]/jobs` | GET | Pending |
| `/api/workspaces/[tenantId]/jobs/[jobId]/replay` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/banner/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/choices` | GET | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/[fileId]/cover` | GET | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/gallery/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/handle` | GET | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/messages` | GET | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/messages/[messageId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover/uploads` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/photo/cover/uploads/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/link-in-bio/publication` | POST | Pending |
| `/api/workspaces/[tenantId]/members` | PUT | PUT |
| `/api/workspaces/[tenantId]/newsletter/analytics` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/analytics/[campaignId]` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/analytics/stats` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/audience/groups` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/audience/groups/[groupId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/newsletter/audience/lists` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/audience/lists/[listId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/newsletter/audience/lists/[listId]/people` | POST, DELETE | Pending |
| `/api/workspaces/[tenantId]/newsletter/audiences` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/automations` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/clicks` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/runs` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/automations/[automationId]/runs/[runId]` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/brand-kit` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/cancel` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/delivery-status` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/duplicate` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/reschedule` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/review` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/schedule` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/send` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/send-test` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/campaigns/[campaignId]/test-sink` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/forms` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/archive` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/counts` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/forms/[formId]/qr` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/images` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/images/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/images/suggest` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/lists` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/lists/[listId]/subscribers` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/lists/[listId]/subscribers/[subscriberId]` | PUT | Pending |
| `/api/workspaces/[tenantId]/newsletter/mailing-address` | PUT | Pending |
| `/api/workspaces/[tenantId]/newsletter/recipient-estimate` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/segments` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-domains` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]` | DELETE | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]/reissue` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-domains/[domainId]/verify` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-identities` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-identities/[identityId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-identities/[identityId]/test-code` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/sender-setup` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/settings` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/newsletter/signup-forms` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/signup-forms/[formId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/newsletter/subscribers` | POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/subscribers/[subscriberId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/newsletter/summary` | GET | Pending |
| `/api/workspaces/[tenantId]/newsletter/templates` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/newsletter/templates/[templateId]` | GET, PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/notifications/preferences` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/office` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/office/bookmarks` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/office/bookmarks/[bookmarkId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/office/browser-notice` | POST | Pending |
| `/api/workspaces/[tenantId]/ownership-transfer` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/ownership-transfer/notifications` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/payments` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/payments/ledger` | GET | Pending |
| `/api/workspaces/[tenantId]/profile` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/profile/images/[field]` | GET | Pending |
| `/api/workspaces/[tenantId]/rights-requests` | GET, POST, PATCH | GET, POST |
| `/api/workspaces/[tenantId]/rights-requests/[requestId]/export` | POST | Pending |
| `/api/workspaces/[tenantId]/social/ads/[...path]` | GET, POST, PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/social/analytics` | GET | Pending |
| `/api/workspaces/[tenantId]/social/analytics/posts/[postId]` | GET | Pending |
| `/api/workspaces/[tenantId]/social/approvals` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/approvals/[approvalId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/social/approvals/notices` | GET | Pending |
| `/api/workspaces/[tenantId]/social/approvals/notices/[noticeId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/social/approvals/settings` | GET, PUT | Pending |
| `/api/workspaces/[tenantId]/social/auto-dm` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/auto-dm/[ruleId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/social/auto-dm/preview` | POST | Pending |
| `/api/workspaces/[tenantId]/social/calendar-feed` | GET, POST, DELETE | Pending |
| `/api/workspaces/[tenantId]/social/connections` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/connections/[connectionId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/social/drafts` | GET, POST | GET, POST |
| `/api/workspaces/[tenantId]/social/drafts/[draftId]` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/social/drafts/preview` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/accounts/[connectionId]/hours` | GET, PATCH | Pending |
| `/api/workspaces/[tenantId]/social/inbox/bulk` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]` | PATCH | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/conversation` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/follow-up` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/notes` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/replies` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/replies/[replyId]` | GET | Pending |
| `/api/workspaces/[tenantId]/social/inbox/items/[itemId]/reply-eligibility` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/labels` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/metadata` | POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/saved-replies` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/inbox/sidebar` | GET | Pending |
| `/api/workspaces/[tenantId]/social/media` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/media/[fileId]/confirm` | POST | Pending |
| `/api/workspaces/[tenantId]/social/media/[fileId]/parts` | POST | Pending |
| `/api/workspaces/[tenantId]/social/planner` | GET | Pending |
| `/api/workspaces/[tenantId]/social/posts` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/posts/[postId]` | GET, PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/social/publishing-status` | GET | Pending |
| `/api/workspaces/[tenantId]/social/schedules` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/social/schedules/[scheduleId]` | PATCH, DELETE | Pending |
| `/api/workspaces/[tenantId]/social/schedules/[scheduleId]/queue` | GET | Pending |
| `/api/workspaces/[tenantId]/social/summary` | GET | Pending |
| `/api/workspaces/[tenantId]/time-zone` | PATCH | Pending |
| `/api/workspaces/[tenantId]/volunteers` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/volunteers/notifications` | GET, POST | Pending |
| `/api/workspaces/[tenantId]/webhook-events` | GET | Pending |
