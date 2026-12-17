# Campaign tasks in shared Tasks

[Decision 9](../decisions/2026-12-13-campaign-page-founder-decisions.md) and [build 5](../plans/campaign-page.md) put the campaign under one project umbrella. Each department gets a task project on Finish. The campaign-wide general project is provisioned on first use. Task projects group work within that umbrella. Migration 0248 preserves existing board, milestone and task IDs, timestamps, actors, versions and ordering. The old tables remain readable and application writes are revoked.

A milestone is a task marked isMilestone. It has its own creator, due date, completion and version, and any number of tasks can reference it by milestoneId. A field on each dependent task alone would lose milestones with no tasks. The shared status open maps to todo in the older API. Campaign dates use midnight UTC. A removed task is archived. Removing a milestone unlinks its tasks.

The #601 activeProjects meter counts active campaigns. Activation is its only check: provisioning departments is never refused, so a ministry over its project limit can still finish a draft or open a board. Each new task checks the tasks meter with delta one. Milestones are not tasks: the tasks meter does not count them (0248 redefines ministry_plan_count) and creating one is never refused. The migration bypasses creation checks. Moved tasks count in subsequent usage reads. Department projects are named "<campaign name> · <label>" from the app's labels (messages/en.json). The one-name rule for active projects covers user projects only, so two campaigns in one ministry can share a name.

## API for the screens

Under `/api/workspaces/{tenantId}/crm`, add `campaign={uuid}` to GET task-projects, tasks, tasks/board or tasks/calendar. Use assignee=any for the whole team on the list and board, and scope=all with from and to on the calendar. Projects include department and campaignId. Task list and board rows include campaignId, isMilestone and milestoneId. Calendar rows include campaignId and isMilestone. The campaign boards, tasks and milestones endpoints preserve their existing payloads and version checks. Campaign-only readers can use the campaign endpoint. Shared Tasks access alone cannot reveal a campaign outside the reader's grants.

## Verification

The restricted-owner upgrade test seeds a board, reached milestone and linked task before migration and verifies both IDs and history after two migration runs. The campaign boards test compares filtered IDs on all three shared reads against a second campaign with the same title. The dashboard and Home fixtures cover the summary and assigned work. Exercise the Campaigns and Tasks matrices, account rights, RLS and unit checks before release.

## Rollback

Pause task writes and capture a snapshot. Reconcile all post-migration changes by tenant and ID, including archived rows, linked milestones and newly created projects. Map open to todo, board_position to position and due dates to UTC days. Preserve shared-only metadata separately. Compare counts and IDs before restoring the 0118 grants and previous application. Keep shared rows for reconciliation and keep the old tables through the contract step. No production migration is authorized here.
