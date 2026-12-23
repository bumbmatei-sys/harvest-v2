# Social media and blog: every screen, and the plan

Founder's ask: "social media scheduler, planned, etc. everything that is about it, and blog creation and scheduling as well". The parts work; the layout is still the old one. Every function stays. Nothing posts for real and every launch switch stays off.

Judged from the screens at `ui-rework` 180e31b12, at 390 and 1440 (rows marked * were judged from the code). Pictures are not committed.

## Screens

Fine = leave it. Small = same layout, fix the named thing. REBUILD = new layout.

| Screen | Phone today | 1440 today | Verdict |
| --- | --- | --- | --- |
| Planner: week, month, day | Six rows of tabs, selects and buttons before the calendar | Title, two toolbars, three filters, a Drafts box beside the grid | REBUILD (A) |
| Planner: queue (list) * | New rows | New rows under the same toolbars | Small: becomes the List view of the planner |
| Drafts panel * | Drawer | Side box, mostly empty | Small: a Drafts chip in List; drag to the calendar stays |
| Approvals * | No screen (the server is there) | No screen | NEW, inside the planner |
| Compose | New full-screen composer | A box, five option rows saying "Pick an account first", a thin preview | Desktop REBUILD, phone small (B) |
| When to post (schedule sheet) * | Drawer | Dialog; only "Automatic" until a schedule exists | Small, plus a dead end |
| Schedule manager * | Drawer | Dialog | Small |
| A post (from the calendar) and delivery results * | Drawer and card | Dialog | Small: one detail drawer (C) |
| Social posts list | Search, chips, rows | Content table | Fine |
| Social dashboard, Analytics | New cards | New cards | Fine |
| Accounts * | New rows | New rows | Small: connect in place from every screen that needs one |
| Inbox * | New | New | Fine (not part of this work) |
| Auto-DM rule list, templates, hours, activity | New cards | New cards | Fine |
| Auto-DM rule editor | Five numbered steps of boxed forms | The same, with a stepper | REBUILD (D) |
| Ads manager, leads, ad rules * | New | New | Fine |
| Ad wizard, "boost a post" * | Steps | Steps | Small: dead end only |
| Articles list | Rows without pictures | A table | Small: rows with covers; Drafts, Scheduled, Published chips |
| Article editor: Write | Stepper card above the page | Stepper in the sidebar, title then toolbar | REBUILD (E) |
| Article editor: Settings and SEO | A second page of boxed fields | The same | REBUILD: rows under the text |
| Article editor: Publish | A third page | The same | REBUILD: one Publish drawer |
| Connected (external) blogs * | Cards in the Publish page | The same | Small: moves into the Publish drawer |
| Blog settings * | Drawer | Dialog | Fine |
| Public blog index | Own header, one grey card | The same | REBUILD (F) |
| Public article | Text only, no cover, no author, no "more" | The same | REBUILD (F) |

## A. Planner (posts and articles in one calendar)

- **Top, one row.** Month title with arrows, Week / Month / List, a Filter button (accounts, networks, status, schedule, as chips inside), New post. No second title, no subtitle. The tabs Compose / Calendar / Queue go: Queue is List, Compose is New post.
- **1440.** The calendar takes the full width. Drafts open as a side drawer from a button with their count. Drag an entry to another time; click an empty time to write for that time.
- **390.** Week strip, then the day's entries as cards; an empty time or day offers "Write for this day". Month is a small grid with dots that picks the day.
- **Each entry.** Network mark or article mark, time, first words, status colour (draft grey, scheduled blue, waiting for approval gold, published green, failed red). The colour always comes with a word or icon.
- **Approvals in place.** An entry waiting for approval shows Approve and Decline on its card and in its drawer, to the roles the server allows. A chip "Waiting for you (n)" appears only when n > 0.
- **Reuses:** the shared month and week calendar, `PhonePostCard`, `PillRow` / `ChipRow`, `StatusBadge`, the existing drawers, the existing approvals routes.

## B. Composer (one screen)

- **1440.** Left: accounts as round marks, then the text with media inside the same surface, then small buttons under it (picture, emoji, first comment, more). Right, always visible: the preview, one tab per chosen network. No outer box, no list of switched-off options: an option appears when a chosen account supports it.
- **390.** Today's composer with a Write / Preview switch.
- **A refusal** reads under the account that refuses ("Instagram needs a picture"), with the button that fixes it; Publish says the same.
- **When.** One control: Now, Queue (next free slot), Own time, Save draft; Best time only when the analytics have real data for it, otherwise it is not shown.
- **Reuses:** `ComposerPreview`, `MediaStrip`, `PlatformRing`, `DestinationCard` (per-network settings, opened from its account), `ScheduleDialog` / `PhoneScheduleSheet`, `PhoneComposer`. Desktop keeps the app shell; the builder shell is for things made of rows, so the composer does not use it.

## C. A post

A drawer (side on desktop, bottom on phone): the preview, the status with its reason, when and where, then Edit, Move, Duplicate, Retry, Approve / Decline, Cancel. Delivery results per network are rows in it. **Reuses:** `ComposerPreview`, `DeliveryResults`, the current post dialog's actions.

## D. Auto-DM rule

The shared builder shell: header with Back, name, save state, Try it, and Turn on. Below, four rows instead of five steps: **When** (trigger and account), **Words**, **Reply**, **Limits and hours**; a row opens its own drawer (phone) or panel (1440). The review step becomes the Turn on drawer, listing what is missing, each line opening its row. Activity stays a tab. The preview bubble and test mode sit beside on 1440, behind Try it on the phone. No up and down arrows.

**Reuses:** Builder 10's `builder-phone` and its desktop counterpart, the current `editor-steps` fields (restyled, same checks), the current test panel.

## E. Article editor (writing first)

- **1440 and 390:** header with Back, save state, Preview, Publish. The page: cover inside the picture (tap to add or change), title, full writing toolbar, text. Under the text, rows: **Address**, **Search text**, **Author**, **Related**, each opening a drawer (search text keeps the search-result preview). One scroll, no steps.
- **Publish drawer:** Now or At a time; Harvest blog page switch; also on connected blogs; **Share on social** as a linked draft (Builder 13's linked drafts, theirs, not a second copy). Missing things are listed with a tap to fix.
- **Reuses:** `DocEditorSurface`, `FilePicker`, `SearchPreview`, `ExternalBlogSection`, `LinkedRecords`, the builder header.

## F. Public article and blog

- Cover across the top, title, author line (picture, name, date, reading time), text at reading width, then "More articles".
- The index: the newest article large, then rows.
- **Reuses:** Builder 10's article cards for the index, "More articles" and link previews, in the public page's look. No cards of my own.

## No dead ends

| Where | Today | Change |
| --- | --- | --- |
| Any social screen with no account | A link away | Connect right there, then continue |
| Planner or list with nothing | "No drafts" box | "Write a post" / "Write an article" |
| Schedule picker with only "Automatic" | Nothing to choose | "New schedule" in the picker; saved, it is selected |
| Auto-DM on a Harvest post, no posts | Choice disabled | "New post", then back to the rule with nothing lost |
| Ads, boost with no posts | A notice | "New post", then back to the ad with nothing lost. Only a published post can be boosted; a scheduled one says so |

## Order and needs

1. Planner and composer (pictures). 2. Article editor, list, public pages (separate pictures). 3. Auto-DM rule and the dead ends.

- Needs from Builder 10: the builder shell (D, E) and the article cards (F). Needs from Builder 13: linked drafts (E).
- No new kit items. No migration expected (0324 held in reserve).
