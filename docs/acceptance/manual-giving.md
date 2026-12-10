# Manual giving (server)

Founder decision, 10 Dec 2026: until the LLC and a donations provider, a ministry shares its own giving link (Wise, Revolut, PayPal and similar) and records each gift by hand. Harvest moves no money and sends nothing.

Migration `0220_manual_giving` adds general gifts (no fundraising page, optionally a campaign or a fund name), donor history per CRM person, numbered receipts and yearly statements, and recurring givers with "expected, not recorded yet" and one bell reminder per due date. Owners and admins only, behind the existing fundraising gate.

## Notes and gates before activation

- **Receipt PDFs use a standard font.** Latin-1 letters (é, ü, ñ) print as written; letters outside it lose their accent (ă, ș, ț print as a, s, t) instead of "?". The JSON view keeps the original text. Before receipts go to real donors, embed a Unicode font so every name prints exactly.
- **Statement numbers on a contact merge** do not move: each stays with the person and (year, currency) it was issued for, so the target's own numbers never collide. The target's next statement gets its own number. Recurring schedules do move to the target.
- **Restricted owner.** The merge and erasure patches run under the definer's owner and are allowed by 0220's owner policies (`TO current_user`, scoped by `app.manual_giving_contact_tenant`). The `crm-imports` restricted-owner harness grants the same rights to its stand-in role.
- Nothing here is switched on: production migrations 0031 onward are still unapplied.

## Screens (founder approval of the kit list, 10 Dec 2026)

No migration and no server change; the screens call the routes above. Owners and admins only (the menu entries need `giving:record`, the Giving tab `giving:read_donors`), behind the fundraising switch.

- **Giving > Gifts** (`/giving/gifts`): every gift and correction, Record gift (general: optional outreach campaign or fund name, optional CRM person or name, method, reference), and for a general gift Receipt, Correct and Refund. The list names no donor: the ledger read it uses carries none, so the donor shows on the receipt and on the person's Giving tab.
- **Receipt** (`/giving/gifts/:entryId/receipt`) and **yearly statement** (`/crm/people/:contactId/statements/:year`): printable, with Print and Download PDF.
- **Person > Giving tab**: every gift, totals per currency, first and last gift, count, a Statement link per year.
- **Giving > Recurring gifts** (`/giving/recurring`): add, change the end date, end; settled and not-recorded-yet due dates; Record gift on a due date settles it. The bell's reminders open this page.
- **Giving > Import statement** (`/giving/import`): upload, map columns, review suggestions, confirm or discard per row or selection.
- **Giving > Receipts** (`/giving/receipt-settings`): the footer.
- Browser test: `tests/e2e/manual-giving.spec.ts`.
