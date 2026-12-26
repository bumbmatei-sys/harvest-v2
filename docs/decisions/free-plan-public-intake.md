# Free plan: what happens to public ways in at 100 people

Founder decision, 25 December 2026.

When a Free ministry reaches its 100 people while a public way in is open, the open forms keep working for 30 more days, for at most 100 extra people,
whichever ends first. The owner gets a clear notice. No answer is lost and nothing is ever charged automatically. Then the form says it is closed for now.

As built (migration 0419, only under `HARVEST_PLAN_ENFORCEMENT=enforced`, which production never is):

- The period starts at the first person over 100 and belongs to the whole ministry: hosted forms, link-in-bio messages and sign-ups, response forms,
  newsletter confirmations, account claims and people converted from ad leads. Event registration creates no person.
- Extra people are ordinary people: readable, editable and exportable. People added by hand or imported stop at 100.
- A new period only after the ministry has been at 100 or fewer for 30 days. Under the limit again, the forms open again.
- Owners are told in the app at the start, seven days before the end and at the end. The last two are written when the owner next reads their notices or a
  visitor next opens one of the forms; there is no scheduled job.
- A closed form says so before anyone types. An answer sent after that is refused and said to be refused. An answer already being sent is kept, so a
  few people can arrive past the 100 extra when several send at once.
- Joining a community that is at its member limit answers "This community is full right now". Applications and invitations accepted by the ministry are
  checked as before. Handing a ministry over consults no limit, so it never fails for one while the number of admins stays the same.
