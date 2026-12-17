# Forms builder rework plan

13 December 2026. Direction only: this plan approves no build, migration or deployment. Founder decisions behind it: [13 Dec 2026](../decisions/2026-12-13-forms-founder-decisions.md), also listed at the end. Read from `main` at `1d274a4` (13 Dec 2026), with open PRs #566 (Settings), #567 (CRM) and #568 (link in bio) beside it. It covers the six Forms rows in Phase 7 of the roadmap, from the founder's 12 Dec staging test. Hosted forms stay hard-off in production, and every build PR below still needs its kit approval list, an independent review and desktop and phone screenshots in day and night.

## In one screen

- **Header:** Saved, Undo and Redo move into the app's top bar, next to Publish. The form title and the in-page breadcrumb row go.
- **Views:** Build, Settings and Preview become the page pill row, the first thing under the top bar, and they stay in reach on phones.
- **Hidden while building:** the response count and the Draft label leave the editor. The Publish button carries the state; the count moves to the forms list.
- **Depth:** the form header, every question and the consent block become raised cards with a coloured type chip, on the page background, in every theme and in dark mode.
- **Settings gets:** cover image, profile image, Start page and End page. Build is only the form itself.
- **Images from the phone:** the cover takes an upload, a ministry image or a colour band; the profile image takes an upload from a computer or phone. Both optional.
- **Newsletter sign-up forms and ad lead forms** use the same editor, so they get all of this with no separate work.

## What is broken in the tabs today, and why

Read in `src/components/crm/forms/form-editor.tsx` and the shared `src/components/ui/tabs.tsx`, with the theme colours measured from `src/lib/theme-registry.ts`. No new screenshots were taken for this plan, so this comes from the code, the November screenshots and the founder's staging notes.

1. **The selected tab is almost invisible.** The tab bar is drawn in the muted colour and the selected tab in the page colour. In all 13 themes, in day and night, those two differ by only 1.00 to 1.20 to 1 in contrast. In day mode only a faint shadow marks the selected tab; in night mode only a 30% input tint.
2. **The bar shares a wrapping row with four other things.** The response count, the Draft label, the tab bar and the actions (open, Copy, Publish) sit in one row that wraps. Below 640px the bar is pushed to its own last row under the two labels. In the 23 Nov phone screenshot the selected Build tab's outline spills outside the bar.
3. **Two rows of chrome before the form starts.** Row one is the breadcrumb (Forms > title) with Saved, Undo and Redo; row two is the labels, tabs and actions; then the Start page / End page switcher. On a phone the form title starts about halfway down the first screen.
4. **Newsletter forms have five tabs** (Build, Settings, Preview, Share, Sign-ups). At 360px the bar scrolls sideways with no edge fade, so Share and Sign-ups are hidden with no sign they exist.
5. **The tabs scroll away.** On a phone, once you scroll down the questions, getting to Preview means scrolling back to the top.

The same flat colours explain the "all white" canvas: question cards are drawn in the card colour on the page colour (1.00 to 1.20 to 1), with no shadow, because the builder draws its own `rounded-xl border bg-card` boxes instead of the shared Card, which carries the soft shadow from #441.

## The new header

The top bar already exists on every page (the shell header), and the editor already puts its phone actions there. The plan puts everything the editor needs there on every width, and nothing else.

**Desktop:** `Grace Community Church › Forms` (the shell's own breadcrumb), then on the right: save status (Saved with a check, Saving, Couldn't save), Undo, Redo, Open, More (Copy link, Unpublish) and the Publish button.

**Phone:** back, then on the right: save status as an icon (the word stays for screen readers), Undo, Redo, More and the Publish pill. No title pill. This fits 360px: four 44px round buttons plus Publish and the back button come to about 330px with the 4px gaps the shell already uses under 370px.

What goes:

- The in-page breadcrumb row (`Forms › Sunday visitor card`) and the form title in the header. The title is edited on the form itself.
- The response count badge and the Draft / Published badge.

The Publish button says where the form stands, so the label is not needed:

| State | Button |
| --- | --- |
| Draft, never published | Publish |
| Published, no changes since | Published, with a check (opens More) |
| Published, edited since | Publish changes |
| Unpublished | Publish again |
| This environment does not serve forms | Publish, outlined; explains why when pressed (as today) |

The response count moves to the forms list as a Responses column (the list already loads each form; the count is one more number). Newsletter forms keep their counts in the Sign-ups view.

Shared change: `ShellHeaderTrail` gets an option with no title, so other editors can do the same later. A failed save keeps its alert with Try again under the header.

## Build, Settings and Preview

The views become the shared page pill row (`PillRow`, kit item `scroll-shadow11`, approved 1 Dec), as the community editor's steps and the desktop view pills already use: one rounded bar on the control colour, each view a pill with its icon, the open one on the selection colour with its inset ring. That selection colour stands out from the control colour by about 1.5 to 1 in every theme, which is what the current bar lacks (founder decision, 13 Dec).

- Icons: Build (pencil), Settings (sliders), Preview (eye), and for newsletter forms Share and Sign-ups. The pills are in-page buttons (the row's `onSelect` items), so the page does not scroll or reload.
- First row of the page, left-aligned, `w-fit` on desktop. On phones the row sticks under the top bar while you scroll.
- Newsletter forms show five pills; on a phone the row scrolls with the fade the pill row already draws at its edges.
- The build PR keeps each view's panel labelled by its pill, so screen readers still hear which view is open.

## Build: sections with depth

Build shows only the form: a header card, the questions, the consent block and Add question. Each part is its own raised surface on the page background, using tokens that already exist in all 13 themes, day and night. No new colour values.

| Part | Look |
| --- | --- |
| Page | Page background, as today |
| Form header card | Shared Card (soft shadow). Shows the cover and profile image as visitors see them, then the title and description, edited in place. Tapping the cover or picture opens Settings > Form page |
| Question card | Shared Card with the control border (1.57 to 1.84 to 1 against the card in every theme, stronger than the plain border's 1.14 to 1.61) and the soft shadow |
| Card top strip | Drag handle, a type chip, Saves to and Required badges, move and delete, on a muted strip divided from the question by a line, so each card reads as two parts |
| Type chip | The type's icon in one of the four section accents (sage, blue, violet, sand) on its soft tint: text questions blue, choices violet, contact details sage, information blocks sand |
| Selected question | The selection colour on the strip with its inset ring, the same "open" look as pills and chips, plus a 2px focus-colour ring around the card |
| Editing area (inside the selected card) | Muted and flat: nested surfaces stay flat, per the elevation rule |
| Consent block | Muted card with the lock, pinned last, visibly different from questions |
| Add question | Full-width dashed outline button |

In dark mode the soft shadow reads faint by design, so the control border and the muted strip carry the depth there. The build PR adds a unit test that checks these border and selection pairs in all 26 palettes, like the chart colour test.

## Settings: what moves in

Settings stays where it is edited, inside the form: #566 keeps item settings with the item and drops every Save bar, and forms already autosave.

Order for a CRM form:

1. **Form page** (new): Cover image, Profile image. Both optional.
2. **Start page** (moved): the welcome screen and its button label. The title and description stay on Build.
3. **End page** (moved from the Build switcher): title, message, Insert name, plus Redirect address and Show resubmit (moved from Submission, because they decide what happens at the end).
4. **After submitting:** Save to, owner, labels. With #567, Organizations only appear when that ministry has them switched on, and pipelines only when Pipelines is shown; a pipeline reads "Pipeline name (adds a journey card)".
5. **Submission:** button label, spam check, attach campaign, attach QR source.
6. **Layout**, 7. **Colours**, 8. **View settings** (open in Build or Preview): unchanged.

Newsletter sign-up forms: Lists, Questions and Consent wording first (as today), then Form page, Start page, End page (the confirmation message), Submission, Layout and Colours.

**Desktop layout:** the live preview on the left and the sections on the right, as today, but each section is a card and only one is open at a time. The preview shows the part you are editing: the end screen while End page is open, the welcome screen for Start page, the header for Form page.

**Phone layout:** a list of rows (icon, name, a short summary such as "Cover set" or "One per page"); each row opens its section full screen with back. This is the same pattern as the Settings area plan in #566.

## Images from the phone

Today the cover is one of five colour bands and the profile image is an https link only.

Settings > Form page gets two controls: **Cover** (wide) and **Profile image** (square). Cover offers Upload (from a computer, or the phone's own picker: camera or photo library), Choose a ministry image, a colour band, and Remove. Profile image offers Upload from a computer or phone, and Remove; there is no link field for new images.

Reuse: the existing cover picker (`EventCoverPicker`) already has the wide and square looks, and link in bio uses it for its profile photo and banner, communities for their picture, campaigns and give pages for their covers. It fits, with one change: today it saves straight to the item with its own request. A form keeps everything in its draft, so the picker gets a mode that hands back the uploaded image and the editor puts it in the draft. That keeps Undo working and publishing frozen with the version.

Server, following the newsletter image routes:

- `POST …/crm/forms/:formId/images` and `…/images/:fileId/confirm`, owners and admins (the forms permission). The image is an ordinary public ministry file, checked and scanned like every cover. Uploads stay closed in production until a real scanner exists, as for every other cover.
- The form definition gets optional `coverFileId` and `logoFileId`. Old forms keep their colour band and link and still show them.
- Save and publish check that the image belongs to the ministry, is public, ready and an image. The public form shows it through the existing public file address.
- No database migration expected: the files table is reused and the definition is JSON (its 64 KB cap is unaffected). The build PR confirms this.
- The cover is decorative for screen readers; the profile image is read as the ministry's name.

## What newsletter sign-up forms and ad lead forms inherit

The newsletter sign-up builder is the same `FormEditor`, and the ad lead form builder uses the same `BuildCanvas`, so they inherit without extra work:

- **Newsletter sign-up forms:** the new header, five view pills, depth on Build, the new Settings order and images. Their End page is the confirmation message, now edited in Settings. Their fixed questions and pinned consent wording are unchanged.
- **Ad lead forms:** depth on the question cards. Ad networks never used the cover or profile image, so nothing is lost when those leave the canvas.
- **Not touched:** the campaign wizard's Connect forms and the community join questions, which have their own editors.

## Kit approval list (proposed)

No new kit item is needed: every piece reuses something already approved. Each build PR still sends this list for the founder's yes before it builds.

| Area | Reuse | Approved | Alternatives |
| --- | --- | --- | --- |
| Views (chosen 13 Dec) | `scroll-shadow11` page pill row (`PillRow`; community editor steps, desktop view pills) | 1 Dec | Not taken: `product-list5` chips; the shared Tabs underline look |
| Header | `ShellHeaderTrail` and the phone round buttons | Existing Harvest pieces | Not taken: Undo and Redo in the More menu on phones |
| Question and header cards | Shared Card with the `shadow-soft` token | Elevation rule, 5 Dec | Studio Admin bordered card without shadow |
| Cover and profile image | `EventCoverPicker` (modelled on the kit's add-product dialog) | In use since 25 Nov | `form-layout11` square cover upload (approved 16 Nov); newsletter `ImagePicker`. Profile image takes uploads only (13 Dec) |
| Settings sections | Collapsible inside shared Card; phone rows like the Settings plan | Existing | `form-layout15` settings with side tab list (approved 21 Nov for forms) |

Preview links: shadcnuikit.com/blocks/ecommerce/product-list, /components/scroll-shadow, /blocks/dashboard-ui/form-layouts.

## Build order

Four PRs, docs-first approval, no migration expected in any of them.

1. **Header and views:** status, Undo and Redo in the top bar; badges out; Publish states; page pill row for the views; sticky row on phones; Responses column in the forms list.
2. **Depth on Build:** header card, question cards, strip, type chips, selected and consent looks; theme contrast test.
3. **Settings:** Form page, Start page and End page sections; one-open sections; preview follows the section; phone full-screen sections.
4. **Images from the phone:** upload routes, picker mode, definition fields, public form rendering, tests.

## Decisions (13 Dec 2026)

The founder answered all eight questions on 13 Dec 2026. The plan above already follows them.

1. **Views:** the page pill row (`scroll-shadow11`), not the chips.
2. **Response count:** a Responses column in the forms list; a Responses view in the form comes later.
3. **Undo and Redo on phones:** buttons in the top bar.
4. **Start page:** a welcome screen switch and its button label, in every layout.
5. **Cover:** upload, a ministry image, or one of the five colour bands.
6. **Profile image:** uploaded as a file from a computer or a phone; no link for new images (forms that already use a link keep showing it).
7. **Settings on phones:** a list of rows, each opening full screen.
8. **Publish button:** shows "Published" with a check when live and unchanged.
