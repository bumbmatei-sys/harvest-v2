# Campaign page founder decisions, 13 December 2026

Direction only. These decisions activate nothing, approve no deployment and apply no production migration. Each still goes through its own PR, kit approval list and independent review. Plan: [campaign page](../plans/campaign-page.md).

Background: the founder's 12 Dec staging test (roadmap Phase 7, Ministry: Campaigns) asked for the campaign page to be reworked with tabs and sections, useless blocks dropped (tools turned on) and wrong ones fixed (assigned people), the wizard's Draft, Saved and Discard moved into the top header, and the duplicate Drafts entry removed.

The founder accepted all eight suggested picks in the main chat on 13 December 2026 ("K1,2,3,4,5,6,7,8 yes").

| # | Question | Decision |
| --- | --- | --- |
| 1 | Tab names and order | Overview, Tasks, Team, Events, Budget, Connect. |
| 2 | One page switching in place, or each tab its own address | Each tab is its own address under one shared campaign header. |
| 3 | Team editable after setup | Yes: a campaign team that lives on the campaign, copied from the wizard draft at Finish (needs a server change and a migration). |
| 4 | Follow-up team | Stays its own list (it grants access to response cases) and is shown as its own section in the Team tab. Not merged into the Counseling department. |
| 5 | Tools chosen in the wizard | No longer shown on the campaign page; every tab always shows. |
| 6 | Drafts | One Draft view in the campaigns list: unfinished setups first, then campaigns not yet active. The separate Drafts entries go. |
| 7 | Edit details after creation | Yes: Edit details in the campaign's ⋯ menu (name, dates, place, cover, description), in its own PR. |
| 8 | Wizard budget estimate | Shown as one line in the Budget tab until the first real budget line exists. |

Other parts of the plan the founder did not change (the five dropped blocks, the four Overview tiles, the phone and desktop layouts, the wizard header change and the build order) stand as accepted.

## Reuse principle (13 December 2026)

In the main chat, right after the answers above, the founder wrote: "We need to make a seamless integration of all features not to build the same thing multiple times in multiple sections." and "Not to reinvent the wheel".

So each campaign tab is a filtered view of the ministry's shared feature, never a campaign-only copy. The plan names the shared piece behind every tab and proposes folding three existing copies back: campaign tasks into Tasks in depth, the campaign team into Volunteers (in place of the new team table in decision 3), and campaign spending into the ministry ledger. Those three change stored data. Asked in the main chat whether to make all three moves, the founder answered "Ok" on 13 December 2026:

| # | Move | Decision |
| --- | --- | --- |
| 9 | Campaign tasks | Campaign boards, tasks and milestones move into the shared Tasks in depth, one project per campaign department. This settles the 5 Dec open question on unifying `campaign_tasks` and CRM tasks. |
| 10 | Campaign team | The campaign team lives in Volunteers (roles already keyed by the campaign departments), replacing the new campaign team table in decision 3. |
| 11 | Campaign spending | Each campaign expense is recorded once, in the ministry ledger; `campaign_expenses` is retired after its rows are moved. Campaign budget lines stay as the plan. |

Each move still ships in its own PR with its migration, kit approval list where it touches screens, and independent review.
