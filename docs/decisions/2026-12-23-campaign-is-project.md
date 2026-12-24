# The campaign is the Project (23 December 2026)

Founder decision for the end-to-end workflows ([PRD](../prd/end-to-end-ministry-workflows.md), [plan](../plans/end-to-end-ministry-workflows.md) section 2.1).

- A ministry campaign **is** the Project. The word on screen is "Project".
- There is no second record: no new `projects` or "initiative" table, and no mapping table. Internal code, routes and database names keep `campaign`.
- Task projects stay task containers inside it, not a second business record.
- The plan's choice between generalising campaigns and adding an umbrella table is settled; its other sections are unchanged.
- The plan files were removed by a docs clean-up and are restored from `f3b4f53d` (merged #592). They describe direction; they do not authorise sending, payments, publishing or switching anything on.
