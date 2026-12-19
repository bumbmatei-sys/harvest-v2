# Campaign team in Volunteers

The [campaign plan](../plans/campaign-page.md) and [decision 10](../decisions/2026-12-13-campaign-page-founder-decisions.md) put team membership in Volunteers. A department is a role within a campaign. One person may serve in several departments. Use the people array for the headcount and the placements for each department. Follow-up case access still comes only from the separate follow-up team.

## API for the screens

Use `/api/workspaces/{tenantId}/campaigns/{campaignId}/team`.

- GET returns campaignId, manage, people (userId and name), departments (key and leader-first placements with userId and leader), and invitations. Campaign readers get names only. Only ministry owners and admins get invitation details or may change the team.
- POST accepts JSON. Use action add with department, userId and optional leader, remove with department and userId, or setLeader with department, userId and a boolean leader. Set each person's flag independently. Removal ends that placement and preserves scheduling history.
- POST action invite takes invitation with department, role (leader or member) and either userId or email. Actions resend and cancel take invitationId. Resend invalidates the first link and creates a new invitation. Delivery remains disabled except for a synthetic test sink.
- Refresh GET after POST succeeds. A stale invitation or placement returns 404. No wizard department means there is no role to populate.

## Verification and rollback

Use synthetic wizard fixtures to check member Finish, viewer reads, duplicate adds across two roles, checklist and list progress, invitation rotation and late acceptance. Run the campaign role matrix and account export coverage against the restricted database owner.

0247 seeds finished drafts once and installs transactional triggers for Finish and acceptance. No task or project is created. Compare active placements by tenant, campaign, department and user with the finished assignments at cutover. If rollback is needed, pause team edits and invitation acceptance, preserve post-cutover changes, restore the previous progress function from 0231 and disable the two sync triggers before reverting the application. Reconcile live changes before resuming draft-based reads. Retain roster rows and scheduling history.
