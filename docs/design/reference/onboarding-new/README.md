# Onboarding in the new design (roadmap U09)

Asked for by the founder on 23 December 2026: every onboarding screen in the rich style of the welcome cards, because the first computer screens felt empty. Steps, order and content come from `../onboarding/onboarding-reference.html`; the look comes from here. Synthetic data only. Every file has a light and a dark version.

- `welcome.html`: phone Welcome, two cards.
- `tour-personal-*`: 5 pages that present the personal app. `tour-ministry-*`: 6 pages that present the ministry app. The tour can be skipped on every page.
- `steps-*`: phone code, profile, ministry type, goal, and Home with first steps.
- `pictures.html`: the ten pictures for the six ministry types and the four goals, large.
- `desktop-{welcome,tour,profile,ministry,goal,home}-*`: 1440 x 900.

## Rules
- One set of 11 pictures (Bible, church, community, course, serving, workspace, people, projects, giving, teaching, messages), one component each, used at three sizes: full page, left side on the computer, small on the choice cards. Do not draw a picture twice.
- Ministry type and goal have their OWN pictures (`pictures.html`), never a shrunk app screen: the founder said the shrunk ones did not fit the role. Church = stained glass windows, Evangelist = microphone, city and crowd, Missionary = globe, route and airmail letter, Ministry or nonprofit = food box with a heart, Christian creator = phone, ring light, sound and book, Something else = tiles to put together. Goals: people joined to the church, calendar and ticket, gift envelope, Bible on a round table. One idea per picture, words large enough to read on the small card, nothing important in the outer 10%. The four goal pictures have a wider background so they never crop.
- Computer: the left side shows the picture of the chosen card with three small facts under it, and follows the choice.
- **The whole picture is always visible, never cropped** (founder, 23 December): all ten are shown on the left side in `desktop-left-side.html`. The background is drawn past the edges so the subject keeps air around it. Check every picture at 1024, 1280, 1440 and 1920 wide and at 700 high: the picture gets smaller, it does not get cut.
- The founder approved these drawings for now; changes may still follow.
- Pictures are drawn in code, hidden from screen readers, without movement, with their own light and dark colors. No faces, no house on a hill. The verse is from the King James text.
- A picture never shows a feature that does not work. If something in a picture is switched off for real people, change the picture.
- Choices are cards with a picture, a colored icon and one check mark; the whole card is the control (radio group). One blue button.
- Profile: the card above the form is a live preview of the name, city and photo.
- "Skip" is always there for ministry type and goal; the app works without them.
- Home: the next step is large with one button, "First steps" (3 to 5 steps for the ministry type and goal) beside or below it. A step ticks itself from what was really done. ••• hides the card; Settings brings it back. It never blocks anything.
- "Ready to use" on Home shows only templates that exist.
- 320 px: pictures get smaller, words and button never get cut off. With the keyboard open the code and the profile form stay visible.
