# Server work per section change (2026-12-13, commit 1d274a4192a3)

Measured locally with `npm run perf:navigation`: production build, `next start`, local Postgres 16, demo ministry seed, owner account, median of 5 runs after one warm-up.
"Section change" is the in-app request (RSC, from the ministry home page). "Full load" is a refresh or first visit. Queries = database queries the request made; rounds = how many of them had to wait for an earlier one (on Cloudflare every query of a request runs one after another, so there rounds = queries). Server ms is this machine with a local database, so it shows server work only, not the network time staging adds per query. The home row is 0 because the measurement starts on home.

| Route | Section change: queries | rounds | transactions | server ms | kB | Full load: queries | server ms |
|---|---|---|---|---|---|---|---|
| `/workspaces/[tenantId]/crm/people` | 31 | 31 | 3 | 56 | 49.3 | 65 | 133 |
| `/workspaces/[tenantId]/crm/companies` | 23 | 23 | 3 | 35 | 25.6 | 57 | 105 |
| `/workspaces/[tenantId]/crm/pipelines` | 22 | 22 | 2 | 42 | 15.5 | 56 | 100 |
| `/workspaces/[tenantId]/crm/tasks` | 21 | 21 | 2 | 27 | 17.8 | 55 | 111 |
| `/workspaces/[tenantId]/crm/reports` | 22 | 22 | 2 | 25 | 4.6 | 56 | 104 |
| `/workspaces/[tenantId]/crm/forms` | 24 | 9 | 3 | 23 | 3.6 | 58 | 85 |
| `/workspaces/[tenantId]/crm/imports` | 14 | 14 | 2 | 23 | 15.9 | 48 | 90 |
| `/workspaces/[tenantId]/church-profile` | 14 | 14 | 2 | 17 | 3.4 | 48 | 84 |
| `/workspaces/[tenantId]/volunteers` | 24 | 24 | 3 | 19 | 4 | 58 | 81 |
| `/workspaces/[tenantId]/campaigns` | 15 | 15 | 2 | 18 | 11.6 | 49 | 77 |
| `/workspaces/[tenantId]/connect/follow-up` | 21 | 21 | 3 | 19 | 5.8 | 55 | 81 |
| `/workspaces/[tenantId]/events` | 12 | 12 | 2 | 26 | 7.7 | 46 | 80 |
| `/workspaces/[tenantId]/files` | 13 | 2 | 2 | 15 | 3.4 | 47 | 84 |
| `/workspaces/[tenantId]/communities` | 14 | 14 | 2 | 21 | 5 | 48 | 101 |
| `/workspaces/[tenantId]/home` | 0 | 0 | 0 | 7 | 0.1 | 99 | 310 |
| `/workspaces/[tenantId]/calendar` | 7 | 7 | 1 | 15 | 3.6 | 41 | 94 |
| `/workspaces/[tenantId]/connect/links` | 10 | 10 | 1 | 20 | 4.4 | 44 | 87 |
| `/workspaces/[tenantId]/giving/fundraising` | 24 | 24 | 3 | 33 | 4.2 | 58 | 90 |
| `/workspaces/[tenantId]/social/dashboard` | 7 | 7 | 1 | 17 | 4.4 | 41 | 96 |
| `/workspaces/[tenantId]/newsletter/dashboard` | 45 | 11 | 5 | 41 | 9.7 | 79 | 124 |
| `/workspaces/[tenantId]/link-in-bio` | 29 | 29 | 3 | 34 | 5 | 63 | 124 |
| `/workspaces/[tenantId]/store` | 21 | 9 | 3 | 23 | 16.5 | 55 | 94 |
| `/workspaces/[tenantId]/store/access` | 15 | 9 | 3 | 21 | 5.7 | 49 | 98 |
| `/workspaces/[tenantId]/store/analytics` | 7 | 7 | 1 | 18 | 4.6 | 41 | 87 |
| `/workspaces/[tenantId]/campaigns/new` | 7 | 7 | 1 | 15 | 4.1 | 41 | 93 |
| `/workspaces/[tenantId]/campaigns/drafts/[draftId]` | 23 | 23 | 3 | 25 | 5.6 | 57 | 92 |

Create campaign, picking a type (POST /api/workspaces/[tenantId]/campaigns/drafts): 10 queries, 57 ms here.
