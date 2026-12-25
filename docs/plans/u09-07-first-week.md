# U09-07: the first week (plan, not built)

Source: `docs/prd/unified-onboarding.md` ONB-07 and ONB-08. Nothing here is built.

## Decided (orchestrator, 24 December 2026)
- One second list on the same Home card, once, titled "Next steps". Same menu; no days enforced; nothing sent.
- The ministry type decides together with the goal. One table in `src/lib/first-steps.ts`: goal x type gives the first list and the second.
- A step already done is never offered. A step the role cannot do, or whose feature is off, is left out. With fewer than two steps left there is no second list.
- The goal screen stays as drawn.
- Totals report: not now. It waits for the privacy review (open item below).

## The table (for approval before building)
| Goal | Ministry type | First list | Then "Next steps" |
|---|---|---|---|
| skipped | church | page, times, people, team | form, followUp, community |
| skipped | nonprofit | page, project, ways, team | form, followUp, community |
| skipped | evangelist / missionary | partners, trip, people, team | form, followUp, community |
| skipped | creator | course, page, people, team | form, followUp, community |
| skipped | none | page, people, event, team | form, followUp, community |
| connect | church | people, times, form, followUp | replies, page, event |
| connect | nonprofit | people, project, form, team | replies, page, event |
| connect | evangelist / missionary | people, partners, trip, followUp | replies, page, event |
| connect | creator | people, form, course, followUp | replies, page, event |
| connect | none | people, form, followUp, team | replies, page, event |
| events | church | event, times, people, share | followUp, page, form |
| events | nonprofit | event, project, share, team | followUp, page, people |
| events | evangelist / missionary | trip, event, partners, share | followUp, page, people |
| events | creator | event, course, share, people | followUp, page, form |
| events | none | event, people, share, team | followUp, page, form |
| giving | church | ways, gift, receipt, team | times, page, people |
| giving | nonprofit | ways, project, gift, receipt | page, people, form |
| giving | evangelist / missionary | ways, partners, gift, trip | receipt, page, people |
| giving | creator | ways, gift, receipt, course | page, people, form |
| giving | none | ways, gift, receipt, team | page, people, form |
| community | church | community, post, invite, event | times, secondPost, page |
| community | nonprofit | community, post, invite, project | secondPost, page, event |
| community | evangelist / missionary | community, post, partners, trip | secondPost, page, event |
| community | creator | community, course, post, invite | secondPost, page, event |
| community | none | community, post, invite, event | secondPost, page |

Evangelist and missionary are one stored type.

| Step | Screen | Ticks when |
|---|---|---|
| page | link in bio | the page is published |
| times | church profile | a service time is saved |
| people | People | a person exists |
| form | new form | a form is published |
| replies ("Share your form") | forms | a form has a reply |
| followUp | tasks | a task is linked to a person |
| team | settings | someone is invited |
| event | new event | an event exists |
| share | events | an event is published |
| ways, gift, receipt | giving | as today |
| community, post, invite | communities | as today |
| secondPost | communities | there are two posts |
| project | new project | a project exists |
| trip | new project, type "mission trip" chosen | a mission-trip project exists |
| partners | newsletter | a newsletter draft exists |
| course | new course | a course exists |

No thank-you note step: I found no screen for one that sends nothing.

Personal second list: save a verse, write a note, join an event. It ticks only from the person's own records, which nobody else sees.

## Open
- **Totals report (keeps U09-07 partly open).** Counts from existing records, groups under ten hidden, no tracking events. Waits for the privacy review.

## Work, in two small pull requests
1. The table and the ministry second list, one column for "second list".
2. Personal second list.

## Tests
A unit test over every cell (length, no repeats between the two lists, known steps only). Resume on another device; hide and bring back; a slow or lost save; ministries from before get nothing new; phone and computer pictures.
