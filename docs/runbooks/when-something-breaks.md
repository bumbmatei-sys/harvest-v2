# When something breaks

For the founder and whoever is on call. Only switches that exist today are named; all of them are listed in [switches.md](../setup/switches.md). Nothing is in production yet: this is how we act once it is.

## Switch off at once

A leak, lost data, or a message or payment nobody wanted. Switch off first, find out after. Change the variable in the hosting dashboard and redeploy.

| What is going wrong | What to do |
| --- | --- |
| Something from Communities is showing what it should not | remove `HARVEST_COMMUNITIES=enabled` |
| A public page or a report on one is the way in | set `HARVEST_PUBLIC_REPORTS=disabled`; unpublish the page |
| A public Docs link shows something private | remove `HARVEST_DOCS_PUBLIC`; withdraw the link |
| The assistant says or does something it should not | remove `HARVEST_ASSISTANT` and `HARVEST_ASSISTANT_PANEL`, `HARVEST_AI_LIVE_MODELS`, `HARVEST_AI_TOOL_EXECUTION` |
| Outgoing webhooks send what they should not | remove `HARVEST_WEBHOOK_DELIVERY` |
| Sign-in mail misbehaves | set `EMAIL_PROVIDER` back to the last one that worked |

Sending to real people, posting to social accounts, ads, connected mail and calendar, and payments are off by constants in the code (switches.md, "Hard-off constants"). If one of them is ever on and misbehaves, the fix is a reviewed change that sets the constant to `false`, deployed at once.

If there is no switch for it, go back to the last good deployment. A database change is never undone by hand: restore as in [database-backups.md](database-backups.md).

## Fix first

Sign-in, or a main path that is broken for everyone: opening the app, people, projects, giving records, publishing a page. Work on nothing else until it is fixed.

## Can wait

One screen on one kind of device, wording, looks, a feature with another way to the same result. It goes to "Known issues" in Help and into the next round.

## Who decides

The founder decides to switch off, to go back, and to tell people. When the founder cannot be reached and data or messages are at risk, whoever is on call switches off and tells the founder at once.

## Who is told

- A leak or lost data: the founder, then the ministries it touches, in words that say what happened and what was done. Legal notice duties are in the privacy decisions under `docs/decisions/`.
- A broken main path: a "Known issues" entry in Help (Harvest staff pages), and "Fixed" when it is.
- Anything a person reported: an answer on their report in Help.

No email is sent from Help.
