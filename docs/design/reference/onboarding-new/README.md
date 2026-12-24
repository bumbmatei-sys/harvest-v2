# Onboarding and the first five minutes (roadmap U09)

Approved by the founder on 23 December 2026. Synthetic data only. Every file has a light and a dark version. Order and content of the steps come from `../onboarding/onboarding-reference.html`; the look and everything below come from here.

## Screens
1. **Welcome:** `welcome.html` (phone) and `desktop-welcome-*`. The founder chose this version over later ones: keep it exactly, pictures included.
2. **Tour:** `personal-final/tour-*` (5 pages) or `ministry-final/tour-*` (8 pages: home, person, finances, social planner, public page, products, community, browser; the founder asked for a tour as varied as the app, not only contact and messages). Skip on every page.
3. **Email code**, then **profile** (`code-profile-name-home-*`). Name is needed, city is optional.
4. **Ministry type** (`ministry-final/roles-goals-*`), can be skipped.
5. **First goal** (`ministry-final/roles-goals-*`), can be skipped.
6. **Name your ministry** (`code-profile-name-home-*`): name, logo, city, address with the check for a free name.
7. **Choose your plan** (`plan-first-event-*`, `desktop-plan-*`): the last step before the app, only for the person who created the ministry.
8. **Home on the first day** with the next step and "First steps", the first event, and Home right after publishing.

Personal accounts go from profile to their Home. Invited people never see steps 4 to 7.

## Pictures (final, founder, 23 December, evening)
The founder rejected app screenshots and drawn phone screens for the ministry, and approved new pictures: "these are perfect, don't change them".
- **Ministry tour (8 pages), ministry type (6) and first goal (4):** `ministry-final/`. Calm landscape over the whole top, one picture per section, rounded white sheet with title, line and blue button. One to one: positions, colors, words, sizes. `draw.cjs` holds every number.
- **Personal tour (5 pages):** `personal-final/`, approved the same evening ("these are perfect, go with these ones"): scripture card with marking colors, church cards, prayer conversation, course stack, serving stack. Same frame and rules as the ministry tour; `personal-final/draw.cjs` holds every number (the later `S.bible`, `S.church`, `S.together`, `S.serve` count).
- **Welcome:** `welcome.html`, unchanged.
- Never screenshots of the app, and no other pictures without the founder's yes.
- Build them as code (SVG components) with the landscape of `<CalmCover>`; extra palettes rose, night, lake and clay are in `draw.cjs`. Decorative (`aria-hidden`); fixed size so nothing jumps. The picture follows the choice with a soft fade; no movement when the person asked for less motion.
- Dark theme: the landscape gets darker, the picture itself stays the same.
- Computer: the same picture on the left with its landscape filling that half, the sheet's content on the right. The whole picture is always visible at 1024, 1280, 1440 and 1920 wide and 700 high: it gets smaller, never cut.

## Plan step
- Free is chosen from the start and is the only plan that can be used. Starter, Pro and Max say "Coming soon"; a tap opens what they contain, with "I want Starter". That keeps the wish only (the ministry stays on Free, nothing is charged) and Harvest tells the person in the app when the plan opens. It can be changed or taken back in Settings > Plan and usage.
- **Prices:** the founder approved the prices on 24 December (`docs/prd/freemium-pricing-business-model.md`, section 2) and wants them on the pricing screens. They come after the drawing with prices is approved; the page without prices stays until then. No payment form, no card, no trial countdown.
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
