# People features (Organizations and Pipelines)

Settings, Ministry, General preferences. Founder decisions of 13 December (questions 1, 2 and 7).

## Release notes

- Migration 0295 (number set at merge) backfills the two switches. Until the run ends it also locks `crm_pipelines` and `audit_logs` (it lifts their forced row security for the one update), besides `workspaces`, `companies` and `opportunities`.
- `HARVEST_PEOPLE_FEATURES=all` makes new ministries start with both on. It is for staging and tests; the production config step refuses it.
