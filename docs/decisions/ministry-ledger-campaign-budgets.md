# Campaign budgets in the ministry ledger

For the ministry ledger's budget comparison, an expense linked to a campaign is recorded once in the ministry ledger. Non-voided `ministry_expenses` are the source of actual spend. `campaign_budget_lines` supply the plan. Existing `campaign_expenses` remain in the campaign budget workflow and are excluded from the ministry ledger comparison, including when the same spend appears in both stores. This read-only decision leaves both stores intact and can be reverted without migrating records.

The comparison uses the campaign budget currency, with USD for a campaign without a wizard draft. An expense in another currency still contributes to that currency's ledger total. It does not contribute to the campaign comparison. There is no currency conversion. Actuals use the complete filtered ledger before pagination. A campaign or category filter also narrows planned lines. Date, transaction type and fundraising filters affect actuals because the plan has no transaction date, type or fundraising link. Remaining is the selected plan minus filtered actuals and can be negative.

The ledger keeps its giving permission. The comparison also respects existing campaign visibility and skips unsupported campaign currencies.
