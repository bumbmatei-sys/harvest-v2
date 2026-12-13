# Founder decisions, 12 and 13 December 2026: sign-in and first screen

These decisions are direction only. They activate nothing, approve no deployment and apply no production migration. Each one still goes through its own PR and review. The plan that uses them is [Sign-in page and first screen plan](../plans/sign-in-and-landing.md).

## 12 December 2026 (staging test rework, recorded in the roadmap's Phase 7)

- **The sign-in page looks bad and needs a rework.** First step: remove the Day/Night switch and the theme dropdown.
- **After sign-in, the Your ministries screen with a ministry-type question is not shown.** People buy a plan; they aren't asked what they are. Its Storage button is removed.
- **One account owns one ministry.**
- **Logo:** the new pixel wheat is used everywhere (concepts in `docs/design/reference/harvest-logo-concepts/`). Inside the app it is the plain gold wheat with no tile. The installed app icon is the blue tile for everyone, with no colour setting.

## 13 December 2026

| # | Topic | Decision |
| --- | --- | --- |
| G1 | Desktop sign-in layout | Not the split screen. Matei will send screenshots of the layout he wants; the desktop layout and its kit item are set from them |
| G2 | Owner who also helps another ministry | Opens the ministry they had open last; their own the first time |
| G3 | Second ministry | Needs another account, because one account owns one ministry |
| G4 | Trial | 5 days free, card taken at checkout |
| G5 | Where to start a ministry | From the free account (get a plan), or from the marketing site, which sends people to buy a plan |
| G6 | Browser tab icon | The blue tile |
| G7 | Ministry name | Asked on one screen right after checkout |
| G8 | Code step | Signs in by itself on the sixth digit; the Sign in button stays |
