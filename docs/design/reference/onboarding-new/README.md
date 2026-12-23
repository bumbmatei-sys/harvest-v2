# Onboarding and the first five minutes (roadmap U09)

Approved by the founder on 23 December 2026. Synthetic data only. Every file has a light and a dark version. Order and content of the steps come from `../onboarding/onboarding-reference.html`; the look and everything below come from here.

## Screens
1. **Welcome:** `welcome.html` (phone) and `desktop-welcome-*`. The founder chose this version over later ones: keep it exactly, pictures included.
2. **Tour:** `tour-personal-*` (5 pages) or `tour-ministry-*` (8 pages: home, person, finances, social planner, public page, products, community, browser; the founder asked for a tour as varied as the app, not only contact and messages), `desktop-tour-*`. Skip on every page.
3. **Email code**, then **profile** (`code-profile-name-home-*`). Name is needed, city is optional.
4. **Ministry type** (`ministry-type-*`, `desktop-type-*`), can be skipped.
5. **First goal** (`goal-*`, `desktop-goal-*`), can be skipped.
6. **Name your ministry** (`code-profile-name-home-*`): name, logo, city, address with the check for a free name.
7. **Choose your plan** (`plan-first-event-*`, `desktop-plan-*`): the last step before the app, only for the person who created the ministry.
8. **Home on the first day** with the next step and "First steps", the first event, and Home right after publishing.

Personal accounts go from profile to their Home. Invited people never see steps 4 to 7.

## Pictures are the approved drawings, exactly
- **The screens inside the phones are the drawings in these files, one to one.** The founder approved them on 23 December and rejected raw screenshots of the running app the same evening: they looked flat, empty and unfinished. Do not take screenshots of the app for onboarding, and do not replace a drawing with one later, without the founder's yes.
- One script renders each phone screen from these HTML files at 390 x 844 at double size, light and dark, into small image files in the repo (or the same markup is built as components, if that looks identical). Same content, covers, colors, cards and thin frame (4 px at 300 px width).
- The page around the phone is also one to one: grey background, rounded white sheet with the title and button, dots, colored icon tiles on the choices.
- `all-app-screens-*` shows every screen side by side: home, person, project, finances, social planner, public page, products, browser, giving, fundraiser, service, newsletter, course, event, community, Bible, churches map, serving.
- Images are decorative for screen readers when the title says the same; otherwise a short alt text. Loaded only when needed, next page preloaded, fixed size so nothing jumps.
- Ministry type and goal: the picture above (phone) or on the left (computer) follows the choice with a soft fade; no movement when the person asked for less motion.
- Computer: the whole phone is always visible, never cut, at 1024, 1280, 1440 and 1920 wide and 700 high: it gets smaller.

| Choice | Screen |
|---|---|
| Church | Sunday service |
| Evangelist | Project |
| Missionary | Newsletter to partners |
| Ministry or nonprofit | Fundraiser |
| Christian creator | Course |
| Something else | Home |
| Connect with my congregation | Person |
| Organize church events | Event |
| Manage giving | Giving |
| Build a community | Community |

## Plan step
- Free is chosen from the start and is the only plan that can be used. Starter, Professional and Organization say "Coming soon"; a tap opens what they contain, with "I want Starter". That keeps the wish only (the ministry stays on Free, nothing is charged) and Harvest tells the person in the app when the plan opens. It can be changed or taken back in Settings > Plan and usage.
- **No prices** until the founder approves them for the public (`docs/prd/freemium-pricing-business-model.md` calls them a hypothesis). No payment form, no card, no trial countdown.
- The lines come from `src/lib/plan-catalog.ts`, never typed in twice; a test compares them. Leave out a line when the feature is not there.
- `changeMinistryPlan` is not called from here.

## First five minutes
- Home shows one next step, large, with one button, and "First steps". The list depends on type and goal:

| Goal | Next step | Then |
|---|---|---|
| Connect | Add the first people | Welcome form, first follow-up, invite the team |
| Events | Plan your first event | Add people, share the event, invite the team |
| Giving | Set up ways to give | First gift, receipt details, invite the team |
| Community | Start your community | Welcome post, invite people, first event |
| Skipped | Finish your public page | Add people, plan an event, invite the team |

Creators start with "Create your first course" and missionaries with "Write to your partners" when they skip the goal.
- Personal: choose a reading plan, find your church, join a community.
- "Start" opens the real editor with what is known already filled in (ministry, city), never a blank form that asks again. Starting points in the editor (Service, Youth, Prayer) use existing templates only.
- A step ticks itself from what was really done, also when it was done elsewhere. After publishing: one quiet confirmation with Share and Open, no confetti, no points.
- ••• hides the card; Settings brings it back. It disappears by itself when all is done. It never blocks anything.
- Empty lists in the first days have the same button as the step.

## Rules
- One blue button per screen. Whole card is the control (radio group), chosen = blue outline. 44 px targets, 320 px wide works, large text works, the button stays above the keyboard.
- Going back keeps everything typed; leaving halfway and coming back continues at the same step, also on another device.
- Clear answers for: wrong or old code, address taken, no connection, two taps on Continue.
