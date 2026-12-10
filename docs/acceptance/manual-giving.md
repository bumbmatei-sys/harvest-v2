# Manual giving (server)

Founder decision, 10 Dec 2026: until the LLC and a donations provider, a ministry shares its own giving link (Wise, Revolut, PayPal and similar) and records each gift by hand. Harvest moves no money and sends nothing.

Migration `0220_manual_giving` adds general gifts (no fundraising page, optionally a campaign or a fund name), donor history per CRM person, numbered receipts and yearly statements, and recurring givers with "expected, not recorded yet" and one bell reminder per due date. Owners and admins only, behind the existing fundraising gate.

## Notes and gates before activation

- **Receipt PDFs use a standard font.** Latin-1 letters (é, ü, ñ) print as written; letters outside it lose their accent (ă, ș, ț print as a, s, t) instead of "?". The JSON view keeps the original text. Before receipts go to real donors, embed a Unicode font so every name prints exactly.
- **Statement numbers on a contact merge** do not move: each stays with the person and (year, currency) it was issued for, so the target's own numbers never collide. The target's next statement gets its own number. Recurring schedules do move to the target.
- **Restricted owner.** The merge and erasure patches run under the definer's owner and are allowed by 0220's owner policies (`TO current_user`, scoped by `app.manual_giving_contact_tenant`). The `crm-imports` restricted-owner harness grants the same rights to its stand-in role.
- Nothing here is switched on: production migrations 0031 onward are still unapplied.
