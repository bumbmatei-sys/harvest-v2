# PRD: outside tools for the AI assistant

**Status:** proposal for founder and independent review, 24 December 2026. Nothing is switched on. Provider: Composio, for the assistant only ([decision](../decisions/2026-12-24-pricing-and-provider-strategy.md)). Extends section 3 of the [assistant product plan](../superpowers/specs/2026-11-19-assistant-product-plan.md); where they differ on Composio, this document is newer. No vendor name appears in the app: people see "Connected tools" and the app's own name (Slack, Notion).

## 1. Why, and the line we do not cross

A person asks the assistant to do something now and then in another app: "Put these three tasks in our Trello board", "Find the budget sheet in Notion". Those are occasional actions, which is what pricing per call suits.

| Need | Goes through |
|---|---|
| Mail, calendar and files of a connected Google or Microsoft account, in the Office screens **and** when the assistant uses them | Harvest's own Office layer (Zernio) |
| Social posts, comments, messages, ads, blogs | Harvest's own social layer (Zernio) |
| Harvest's own people, tasks, projects | Harvest's own tools with approval (CRM-08) |
| Any other app a ministry already uses | Connected tools (Composio) |

The assistant never opens a second connection to a mailbox that Office already has. No background sync, polling, triggers or scheduled runs through connected tools. A tool that duplicates Office or social is not in the list.

## 2. What people see

- **Settings > Connected tools** (owner and administrators): a list of allowed apps, each with "Connect", who connected it and what the assistant may do. Every action starts off and is switched on one by one, reading and changing apart.
- **In the conversation:** when a request needs an app that is not connected, the assistant says so in one line with a button "Connect Notion". No dead end: a member without the right sees who can do it.
- **Before anything changes outside Harvest:** a card with the app, the exact change and the destination, with Approve and Deny. Each change needs its own yes.
- **After it:** one line with the result and a link. A failure says what happened and that nothing was changed, or that the outcome is unknown and must be checked.
- **Allowance reached:** the assistant says that this month's outside actions are used up, when they return, and offers a pack to the owner. Conversation and Harvest's own tools go on within the AI allowance.

Screens follow the design rule: drawing first, approved kit pieces only.

## 3. Rules

1. **Permission is the smallest of all:** app allowed by Harvest, app connected by the ministry, exact action switched on, the person's own role, and the scope the app granted. Checked again when the action runs, not only when it is proposed.
2. **Whose account:** a shared app is connected for the ministry by an owner or administrator. An app that acts as a person (their own notes) is connected by that person and usable by nobody else.
3. **Every change needs a person's yes** in their own signed-in session, bound to the exact content, valid for 10 minutes, usable once (the approved AI-3b design). No "always allow" in this version. The order is fixed, because an outside call cannot be part of our own transaction: first use up the yes and store the run, then call. If anything breaks in between, the outcome is "unknown", it is never tried again by itself, and a new try needs a new yes.
4. **Data out:** only the fields the action needs, shown on the card. Never prayer requests, pastoral notes, giving amounts, a journal, private messages or data about children. Data about a contact goes out only after the yes and never in a reading request. **Reading has no yes, so it has its own gate:** once the server has put such protected data or a contact's record in a conversation (a tool's result, the page it was opened from, memory, or a summary of these), every outside read in the rest of that conversation needs the person's yes on the exact words. After an outside answer is in the conversation, a read runs without a yes only when it opens, in the same app, an item id that the server itself took from that answer; free words need a yes. The words of every read are short and shown. The server decides this from what it knows, never the model. **Its limit:** what a person types themselves cannot be recognized for certain, so the screen says that a search is sent to the other app.
5. **Data in:** an answer from an outside app is untrusted text. It cannot start another action, change permissions or reach the approval route. Not stored beyond the conversation, not used as memory, limited in size.
6. **Secrets** stay on the server. The browser and the model never see a token. Disconnecting revokes it at the provider and stops waiting actions at once.
7. **Allowed list in code,** with a version per app: name, actions, reading or changing, input shape, weight, what may leave. A new action or wider scope starts switched off again.
8. **Audit** without content: who, which app and action, proposed, approved, denied, result, cost weight, time.
9. **Closing a ministry, leaving, or deleting an account** revokes the connections concerned. They belong in the ministry-closing job.

## 4. Cost

Prices per call differ a lot by app and are still to be confirmed ([economics](../design/freemium-pricing/unit-economics.md)). So one call is not always one unit:

| Weight | Provider price per call | Example |
|---|---|---|
| 1 | up to $0.002 | Most apps |
| 5 | up to $0.01 | Expensive sales or ad apps |
| Not allowed | more than $0.01 or unknown | Not in the list |

- An outside action first reserves its worst cost, then settles the real one. Two people at once cannot both take the last part.
- **It counts against the same AI ceiling** as the models ($0.55 / $1.25 / $1.50 a month), so the modelled plan cost cannot grow, but outside actions may use at most *20%* of it: $0.11 / $0.25 / $0.30, or about 55 / 125 / 150 ordinary actions a month. It is a cap, not a pot set aside: a ministry without connected tools has the whole ceiling for the assistant. At the cap the conversation goes on. A pack of 1,000 units ($8) adds a separate balance that is used after the plan's part.
- Hard ceilings: per action, per conversation turn (proposal: 5 outside actions), per person a day, per ministry a month and for all of Harvest a day. At a ceiling it stops and says so; it never charges.
- A failed call is counted when the provider bills it, but shown apart from successful ones.
- With our own verified sign-in apps the price falls to about $0.0003. Only then can a pack hold 5,000 units for the same $8. On the shared sign-in app 5,000 mail calls would cost $10 and lose money.

## 5. Build

Behind a provider-neutral `ExternalTools` interface with a fake provider for all tests: `listApps`, `startConnect`, `finishConnect`, `disconnect`, `execute(action, input, idempotencyKey)`, `health`. Tables (numbers at the join): connected apps, switched-on actions, the audit; usage goes in the shared ledger of the [billing spec](../superpowers/specs/2026-12-24-addons-consumption-billing-design.md). Row-level security per ministry, and per person for personal apps. Off in production in code until the founder approves.

First list (proposal): Notion, Trello, Slack and Asana. Google Sheets is not in it: files of a Google account go through Office. Four apps with two to four actions each, not the whole catalog.

## 6. Accepted when

- A person of another ministry, a member without the right and a removed member each get nothing, also with a guessed id.
- An action never runs without a valid yes; a used, expired or changed yes is refused; a double tap runs once.
- Text in an outside answer that asks for another action, or for a search with a name or prayer request in it, changes nothing and sends nothing without a yes (test with hostile text, also reworded). Opening a page that a search just found needs no yes.
- A crash between the yes and the answer never leads to a second call.
- The ceiling holds with 20 requests at once. A pack is used only after the plan's part. Nothing is charged.
- Mail, calendar, files and social cannot be reached through this route (test over the allowed list).
- Disconnecting stops a waiting action. Closing a ministry leaves no live connection.
- Phone and computer, light and dark, keyboard and screen reader.

## 7. Before a real connection

Founder yes; provider contract, data processing terms, region, retention and deletion confirmed; prices read on the provider's page; own sign-in apps and the reviews Google and Microsoft ask for; privacy text; independent security review. Until then only the fake provider runs.
