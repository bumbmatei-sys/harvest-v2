# Course and product editor

Brief from the founder, 23 December 2026, relayed by the orchestrator. Branch `claude/course-builder` on `ui-rework`. One editor for both kinds
(course = lessons, product = files), on the shell of the page builder (`claude/page-builder`), shared, not copied. No new kit item without sending its
name and link first. No video upload, no paid selling. Migration only if needed (0322).

## Screen

- Phone: full screen, no bottom bar, no steps. Header as learners see it (cover with upload inside, title, short text, author), then the content rows,
  then rows that open drawers: Author, Sales page, Access, Discover, Linked projects. One Publish with only what is missing. Autosave, Undo, Preview.
- Desktop: outline on the left, the open lesson or the live preview on the right, inside the new sidebar and sheet.
- Course content: levels / sections / lessons as rows with drag and Move up / Move down, a coloured tile per lesson (video, text, with files),
  Draft or Published, "Add video lesson", "Add text lesson", "Add section" in place. A lesson is a full screen on the phone.
- Product content: files as rows (type tile, name, size, drag, replace). First pages of a PDF for the owner; a "Look inside" sample for visitors only
  if the owner allows it. Originals stay byte for byte.
- Author page: photo, name, short bio, links, their courses, products and articles; each part off until the person shows it (the person page's
  switches, no second profile). Course page and learner show the real author with photo and link, else the ministry's name as now.
- No dead ends: every "none yet" offers creating it there.

## What exists today (each must still work; tick when carried over)

Editor, both kinds (`catalog-editor.tsx`)
- [ ] Title (120), address (60; follows the title until edited; fixed once published), short summary (2000)
- [ ] Cover: upload or pick from Files, shown only once ready
- [ ] States: draft, publish (with what is missing), unpublish, archive (confirm); read only for those who cannot edit; archived is read only
- [ ] Save keeps the whole draft with the version; "changed elsewhere" with Reload; leave-without-saving question
- [ ] Access: Public, Link only, Community members; communities' shelves on/off; member counts (1 to 4 withheld); share link; change while published
- [ ] New: with no community yet, "New community" right in Access (short create, comes back chosen)
- [ ] Sales page (`sales-page-editor.tsx`): subtitle, long text (block editor), what is included (12), about (heading, text, photo), FAQ (12),
      closing quote and button label, shown-only price with a timed sale (countdown), hide/show reviews
- [ ] Discover listing (opt in) after publish
- [ ] Linked projects (courses)
- [ ] Preview as visitors see it; Open page when published
- [ ] Learner progress summary, counts only (courses)

Course content (`lesson-list-editor.tsx`, `course-structure.ts`)
- [ ] Levels (10), sections (50), lessons (50); own names for the three parts (24 letters)
- [ ] Add, rename, remove (a section only when allowed), move within and across groups without dragging
- [ ] Lesson: title, video link (checked), Published or Draft, text (block editor), Scripture (2000), outline (30 points)
- [ ] 20 files per lesson (upload or from Files, order, remove)

Product content (`catalog-file-picker.tsx`)
- [ ] 20 files: upload, pick from Files, order, remove

Public page and buyer (`catalog-public-page.tsx`, `phone-product-page.tsx`, `download-list.tsx`)
- [ ] Creator bar, hero, long text, buy box (free: enrol or get; priced: shown, button off), what is included, reviews and review form, about, FAQ,
      closing call, progress when enrolled, downloads for those who have it, members-only visibility

Learner (`course-learner.tsx`, `learner/phone-learner.tsx`)
- [ ] Video or text lesson, Overview / Outline / Notes, lesson files, course Resources, About
- [ ] Complete a lesson, previous and next, progress, the module list, continue where left off

Author (`/creators/{tenant}/authors/{author}`)
- [ ] The author's public courses and products, Load more; today a name only, and the learner names the ministry as host
