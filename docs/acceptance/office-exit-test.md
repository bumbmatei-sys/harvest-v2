# Office exit test

`tests/e2e/office-exit-test.spec.ts` runs the same journey in light mode at 1280 × 900 and 390 × 844. The journey steps use the real screens; setup (ministry, community, event, form, campaign and Connect link) and the CRM form submission go through the APIs. It uses a disposable PostgreSQL database, and the test runner's fake mailboxes. It sends no real email, SMS or webhooks.

## What it covers

- A ministry owner publishes a community event. A guest creates a free account with a test email and code, joins the community, and RSVPs **Going** from the member event page.
- The guest submits the hosted CRM **Event registration** form once, through the form's API. People contains a single contact with the form as a source.
- A ministry admin checks the guest in online by tapping the roster control. The check-in survives a reload, and the guest's account data export records the RSVP and attendance for that event.
- The guest explicitly requests follow-up through Connect and verifies the request with their existing account. The claim reuses the People contact. Staff opens the case from Follow-up, assigns it, and works it through to **Closed**. The case links back to the same contact. The account export and case records establish the order of RSVP, check-in, opening the case, and closure.
- The unassigned member receives the same 403 for an existing or unknown case. The check-in API returns the same 404 for an existing or unknown event when access is denied. A separate ministry cannot retrieve the contact, check-in, or case.
- Axe checks the populated check-in roster and Follow-up queue at both widths.

## Not covered

- Public guest registration onto the check-in roster. The roster uses signed-in community RSVPs.
- Follow-up consent captured at registration. The hosted CRM form records its processing acknowledgment. The test collects a separate explicit choice on a verified Connect request.
- Changing the `@example.invalid` vs `@example.test` intake rule. The hosted synthetic intake accepts `@example.test`, which the test uses.
- Opening a Follow-up case from the People page or from an RSVP/check-in rule. The existing **Open cases** action uses verified Connect responses.
- Displaying attendance and the combined RSVP, check-in, and follow-up history on the People activity timeline. The test reads attendance from the guest's data export and follow-up events from the case.
- The hosted form page itself rendered in a browser. This journey, and `crm-forms-publication.spec.ts`, use the form's API (`GET /f/{slug}` for the proof, `POST /f/{slug}/submit`), and no browser spec renders the public form page yet.
- Offline check-in, QR passes, dark mode and real delivery.

## Run locally

Run from the repository root with dependencies and Playwright Chromium installed. The Playwright configuration starts the local server and database.

```sh
npm run test:e2e -- tests/e2e/office-exit-test.spec.ts
```

To run the Office exit test and its neighbouring specs:

```sh
npm run test:e2e -- tests/e2e/office-exit-test.spec.ts tests/e2e/event-checkin.spec.ts tests/e2e/crm-reports-followups.spec.ts tests/e2e/newsletter-signup-forms.spec.ts
npm run lint
npm run typecheck
```
