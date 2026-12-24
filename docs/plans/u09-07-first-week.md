# U09-07: the first week (plan, not built)

Source: `docs/prd/unified-onboarding.md` ONB-07 and ONB-08. Nothing here is approved or built.

## Proposal
No new screen. The Home card "First steps" goes on after its first list is done, with one short second list chosen by what the person really did. It ticks from real records, hides from the same menu and ends by itself. No days are enforced and nothing is sent.

| Who | After the first list | Second list (only what is on and permitted) |
|---|---|---|
| Ministry, connect | contacts, form, follow-up done | share the form, finish the public page, plan an event |
| Ministry, events | first event done | add people from the event, a follow-up, the public page |
| Ministry, giving | ways to give done | receipt details, a thank-you note, the public page |
| Ministry, community | community started | a second post, invite people, a gathering |
| Person | plan, church, community | save a verse, write a note, join an event |

Rules:
- A step already done is never offered.
- A step whose feature is off, or outside the person's role, is left out.
- The second list appears once. Hiding either list hides both until brought back in Settings.

## Measuring: totals only
No tracking events and no per-person timeline. One staff-only report counts from records that already exist:
- ministries created, and how many have each first-list step done;
- the same seven and thirty days after creation;
- groups smaller than ten are not shown.

Personal activity (reading, notes, prayer) is not counted. No faith scoring or ranking. Time-to-first-action and drop-off need new event data, so they are left out until privacy review approves it.

## Work, in three small pull requests
1. Ministry second list: rules in `src/lib/first-steps.ts`, one column for "second list", card unchanged.
2. Personal second list.
3. Staff totals report (needs the privacy review first).

## Tests
Resume on another device; cancel (hide) and bring back; a slow or lost save; accounts and ministries from before get nothing new; phone and computer pictures.

## To decide
1. Is a second list wanted at all, or does the card simply end after the first?
2. Are the lists above right?
3. Totals report now, or after the privacy review?
