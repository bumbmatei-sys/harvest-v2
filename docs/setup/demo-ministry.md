# Demo ministry (screenshots)

`npm run demo:seed` creates "Grace Community Church" for an existing synthetic account that does not own a ministry yet (one owned ministry per account, so the seed is refused for an owner who already has one): 40 made-up people (`@example.invalid`) with Partner, Volunteer and Leader tags (a multi-select "Tags" person field), five organizations, a few starred people, gifts across the last 60 days, three communities with posts (initials, no pictures), two task projects with six tasks (some assigned by a demo admin, so notifications appear) and three published events. Everything is written through Harvest's own services as a ministry member, so permissions, row-level security and audits apply. Nothing is sent and no provider is called.

It runs only against the local test database the browser tests use: `NODE_ENV` and `HARVEST_ENV` never `production`, `HARVEST_DEMO_SEED=1`, `HARVEST_ENV=test`, `DATABASE_URL` a loopback `harvest_test*` database as `harvest_app`, and an owner email on `example.invalid` or `example.test`. The owner must have signed in once. A second run for the same owner refuses (`DEMO_SEED_ALREADY_SEEDED`).

The seed encrypts contact details with the server's CRM keys, so it takes the same `CRM_CONTACT_KEK_V1` and `CRM_LOOKUP_KEY_V1` the running server uses (the browser-test server writes them to `$HARVEST_E2E_MAILBOX.crm-keys`).

```sh
eval "$(node -e 'for (const [k, v] of Object.entries(require(process.argv[1]))) console.log(`export ${k}=${v}`)' "$HARVEST_E2E_MAILBOX.crm-keys")"
HARVEST_DEMO_SEED=1 HARVEST_ENV=test DATABASE_URL="$(cat "$HARVEST_E2E_MAILBOX.database")" \
HARVEST_DEMO_OWNER_EMAIL=pr03-<id>@example.test \
HARVEST_DEMO_ADMIN_URL="$(cat "$HARVEST_E2E_MAILBOX.admin")" \
npm run demo:seed
```

`HARVEST_DEMO_ADMIN_URL` is optional: a privileged connection to the same local database, used only to back-date the people's added dates so the Contacts trend has 60 days to draw. Mail threads and calendar events live in the in-memory fake providers: `seedDemoOffice()` in `scripts/demo-ministry-data.ts` fills them in unit tests, and browser specs serve them by route interception as `tests/e2e/office-phone.spec.ts` does. Errors print an identifier only; set `HARVEST_DEMO_DEBUG=1` for details.
