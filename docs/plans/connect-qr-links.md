# Connect QR and link screens, and the Connect page builder: plan

Status: plan only, 13 Dec 2026. Founder decisions: [13 Dec Connect record](../decisions/2026-12-13-connect-founder-decisions.md). Nothing here is built, switched on or deployed. Checked against main at `1d274a4`, the Connect PRD (`docs/prd/harvest-connect-qr-to-discipleship.md`), the slice list (HC-01 to HC-20), the 12 and 13 Dec founder decisions in open PRs #566, #567 and #568, and the code under `src/components/connect-admin`, `src/components/connect` and `src/app/workspaces/[tenantId]/connect`.

## Short answer

- **The evangelistic response QR is one Connect link with a response form attached.** It is for people at an event who want a next step: free reading straight away and, if they choose, a conversation, a free account or a community.
- **Each ministry designs its own Connect page** in a page builder (Connect > Pages), from blocks, like link in bio. A QR link opens the page it is set to.
- **Guests never see "Coming soon".** A block that can't work yet is left off the guest page. Staff still see it in the builder and in Preview.
- **"Create a free account" works now,** on the Connect page and on the marketing site. "Talk to someone" waits until collection is switched on; staging gets a test mode.
- **One place to manage links:** Connect > QR & links. A link opens one detail page with one main button that changes with its state (Publish, Share, Publish again). Rare and risky actions move into a More menu.

## 1. What each QR code and link is for

| Type | Where it lives | Who scans it | What it opens |
| --- | --- | --- | --- |
| Campaign QR (Connect link) | Connect > QR & links, made per campaign | Anyone at the event: a poster, screen or flyer for one night, venue or screen | The campaign's welcome page at `/c/<code>`: welcome, free starter resources, optional suggestions |
| Evangelistic response QR | The same Connect link with a response form attached (wizard step 7, "Evangelistic Response Form") | People who responded at the altar call or want to know more, alone or with a counselor | The same welcome page, plus the short request form: talk to someone, account invitation, newsletter, each a separate unticked choice |
| Short link | Shown under every QR code, `/s/XXXX-XXXX-XXXX` | People whose phone can't scan, or who hear it read out | Exactly the same page as the QR code |
| Link in bio QR | Link in bio (now the ministry page, 13 Dec) | Anyone who wants to know the ministry: business card, bulletin, flyer | The ministry's public page `/l/<handle>` |
| Newsletter sign-up QR | Newsletter > Forms | People who want the newsletter | The sign-up form |

The last two use the same QR drawing code but are not Connect links: they have no campaign, no expiry and no response form. Decided 13 Dec: they stay in their own areas and borrow the same Download menu. Link in bio lives in Public, where the website builder and blog will also go once they are built.

## 2. What a guest sees, step by step

**Today**, on staging and in production, a scan shows the welcome, the free resources card, the optional organizer suggestions and community, and two cards with a disabled "Coming soon" button: "Connect with someone" and "Make yourself at home". Their text says "This option will be available later". That is what you saw on 12 Dec. They are disabled because real collection is hard-off everywhere except a local test database (`syntheticIntakeEnabled`), and the 13 Dec staging decision kept public intake off.

**Target:**

1. **Scan.** The page opens in a second or two, with no sign-in, cookie or tracking. A paused, expired or retired code opens the general resources page instead.
2. **The ministry's Connect page.** The guest sees whatever the ministry built in the page builder (section 5). A link with no page shows the general welcome and the starter guide.
3. **A typical page,** top to bottom: the welcome heading and message; Start reading (the free starter guide); Talk to someone (only when collection is on and the link has a response form); Contact us (the ministry's email, phone, WhatsApp or a link); Create a free account (sign-in with an email code, then the free app or the chosen community); a community, course or product the ministry picked; a video, an event, testimonials or links.
4. **If they choose Talk to someone:** a short form on its own screen. Preferred name (optional), email or phone (only the one needed), separate unticked choices for follow-up and newsletter, the notice. Send.
5. **Thank you screen:** what happens next ("Someone from {ministry} will get in touch"), the private code to change or erase the request, and the thank you blocks the ministry chose.
6. **Afterwards:** the request appears in the ministry's follow-up queue. Nothing else happens because of the scan.

Removed from today's page: the second "Explore free Harvest resources" button (the hero and the resources card both had one) and the vague title "Make yourself at home".

## 3. The Coming soon options: build, hide or drop

| Option on the guest page | Today | Plan (decided 13 Dec unless marked) |
| --- | --- | --- |
| Connect with someone (follow-up request) | Disabled, "Coming soon" | **Hidden for guests** until collection is switched on. The form, consent records, receipt, withdrawal and follow-up queue are built (HC-05, HC-13, HC-14), so switching on is an activation step, not new work. On staging it works in test mode: reserved test addresses only, nothing sent, impossible in production. |
| Make yourself at home (account invitation) | Disabled, "Coming soon" | **Build now** as the "Create a free account" block: a link to sign-in that doesn't connect the scan to the account and tells the ministry nothing. The marketing site gets the same sign-up. The invitation that links a response to an account (HC-07) stays off with collection. |
| (new) Contact the ministry | Not there | **Build now** as a block: the public email, phone or WhatsApp from Ministry details, or a link. |
| Beginner course | Offered only after a response | **Dropped:** there is no separate beginner course. The ministry builds a course in its own Courses section (video or just text) and puts it on the Connect page with the Course block. |
| Campaign wizard step 7 switches | Six switches with PRD names | Proposed, not decided: keep them, renamed to the guest page's words ("Response form", "Free accounts", "Follow-up", "Church referrals", "Community suggestion", "Registration"). |

Rule for every screen: a guest sees only what works. Staff see everything in Preview, with one line: "Collecting answers is off until launch."

## 4. Screen problems found in the code

- **Two places manage the same links.** The campaign's QR page shows every link as a big card with all buttons inline; Connect > QR & links has a list and a detail page. Edit page, Preview and Present always go back to the campaign page, even when you came from the ministry list.
- **The detail page puts nine buttons together:** Edit landing page, Preview, Present, then Publish, Pause, Rotate code and Archive, all the same size. Archive (permanent) sits next to Preview.
- **"Rotate code" and "Archive" are unclear.** Rotating makes every printed copy stop working; archiving retires the link for good.
- **Download has six items** in two groups ("Standard (black on white)", "Brand frame"), each PNG, SVG and PDF.
- **Publish opens a checklist** where most lines are notes, not checks ("No public title", "Response collection is not enabled").
- **The create form has four fields with a help paragraph under each,** and Public title repeats the page editor's heading. Language offers English only.
- **Status words differ:** the badge says Live, the filter chip says Active. Expired and retired links have no chip.
- **No numbers:** visits are not counted per link (only in local test mode).

## 5. New layout

### Connect page builder (Connect > Pages)

Decided 13 Dec: each ministry builds its Connect page the way it wants, in its own section of the app.

- **Where:** a new Pages entry in Connect, next to QR & links. The list shows each page with its status (Draft or Published) and how many links use it. The + button creates a page.
- **One page, many links:** a page is its own item and each QR link picks one (default: the campaign's page). A ministry can reuse one page for every night of a crusade, or make one per language or venue. Today's per-link landing pages become pages when this ships (a migration in that PR).
- **Editor:** the shared editor shell with the live phone preview, as in link in bio. Steps: Page (heading, message, cover picture), Blocks (add, reorder, hide), Thank you (what shows after a request), Publish.
- **Blocks,** reused from link in bio wherever one exists: Text, Link, Video, Event, Countdown, Community, Course (pick one of the ministry's own courses from Courses), Products, Files, Testimonials, Gallery, Contact, Location, Newsletter. New Connect-only blocks: Start reading (the Harvest starter guide), Talk to someone (the response form, shown to guests only when collection is on) and Create a free account.
- **Left out on purpose:** link in bio's Message me form (public intake stays off) and the Giving block (the PRD keeps giving off response pages; proposed default).
- **Publishing:** drafts are private. Publish makes the new version live on every link that uses the page. Paused, expired and retired links stay unavailable.
- **Who:** campaign editors build; owners and admins publish, as in today's landing editor.
- **Preview:** the guest view. Blocks that can't work yet show "Off until launch" to staff only.
- **Updated 26 Dec 2026:** a preview shows only what visitors get, so blocks that can't work yet are left off it too (no "Off until launch" cards).

### Built once, reused everywhere

Founder principle, 13 Dec: one feature is built once and reused everywhere, "not to reinvent the wheel". The Connect page builder is **link in bio's editor with a second page kind**, not a new editor. Every part uses a piece that already exists:

| Part of the Connect page | Shared piece it uses |
| --- | --- |
| Editor, steps, live preview, save bar | The shared editor shell and live preview that link in bio uses, with the save bars decided on 13 Dec |
| Blocks and their public views | Link in bio's block catalogue (`src/lib/link-in-bio.ts`, `src/components/link-in-bio/blocks`). The three Connect blocks are added to that one catalogue, not copied |
| Course block | A course from the ministry's own Courses section, through link in bio's courses and products block |
| Products, files | The same courses and products and files blocks |
| Community | Link in bio's community block, from Communities |
| Talk to someone (response form) | A form made in the shared forms builder. Connect keeps only its consent, receipt and follow-up rules on the server |
| Newsletter | A newsletter sign-up form, through link in bio's newsletter block |
| Contact the ministry | The facts in Ministry details (#568), through link in bio's contact block |
| Create a free account | The existing email-code sign-in and free app onboarding |
| Draft, publish and versions | One publish model shared with link in bio |
| QR code, Download menu, Share | The Connect QR renderer, one Download menu for every QR code in Harvest, and the share dialog link in bio uses |
| Lists and badges | The shared table, phone list header, chips and status badges |
| After a request | The existing follow-up queue and CRM |
| Scan counts | The existing Connect totals (HC-15), totals only |

Where a shared piece lacks something Connect needs, that piece gets it, so every feature that uses it gains it too.

### List: Connect > QR & links

- **Phone:** search, chips All, Live, Paused, Drafts, Ended (expired and retired), count line, then one row per link: QR icon, name, status, "short address · campaign". Round + button creates. As today, with the extra chip.
- **Desktop:** the shared table (Name, Status, Campaign, Address, Created) with a row menu: Copy link, Download, Open.
- **The campaign's Connect page** shows the same list filtered to that campaign, instead of its own big cards.

### Detail page (one link)

- **Top card:** the QR code, the name, the status badge, the short address with Copy, and **one main button** by state: Draft → Publish; Live → Share; Paused or Expired → Publish again.
- **Share** opens a sheet with Copy link, Download and Present on a screen.
- **Page section:** the Connect page this link opens, with Change, Edit the page and Preview as a guest.
- **Details section:** campaign, response form, end date, scans this week, joins from this page.
- **More menu** (phone top bar, desktop next to the name): Pause, Change end date, Replace code, Retire link.
- **Desktop:** the same parts in two columns, the QR card on the left and the sections on the right.
- Preview, Present and Edit the page always come back to this page.

### Download

One menu with three lines and a colour choice at the top:

- Colours: Black on white (default) or Ministry colours
- For printing (PDF, A4)
- Image (PNG)
- For designers (SVG)

On phones it is a bottom sheet.

### Publish, Pause, Replace code, Retire

- **Publish:** a short sheet: "Publish this link? Anyone who scans it sees the guest page." The only blocker shown is a response form that isn't published. "Add an end date" is optional. After publishing, the main button becomes Share.
- **Pause:** confirm. "People who scan it see the general resources page until you publish again."
- **Replace code:** confirm. "Every printed or shared copy stops working. Use it if the code went somewhere it shouldn't."
- **Retire link:** red confirm. "Its codes never work again. This can't be undone." The link moves to Ended.

### Create

Phone full screen, desktop dialog. Four fields, no help paragraphs: Campaign, Name (for your team only), Page (a Connect page, default the campaign's), Response form (none, or a published form; fixed once the link is made). Language shows only once a second language exists. The public title moves into the page builder. After Create, the new link's detail page opens.

### Preview and Present

- **Preview:** the guest page full screen with a slim top bar: "Preview · Draft", the status, and Close. The form shows with Send turned off.
- **Present:** as today (big code, short address). Exit returns to the detail page.

## 6. Kit approval

Most parts are already approved and in use: QrImage, CopyLink, the Download menu (profile-block14), list-block4 and list-block29 rows, badge1, product-list5 chips, tables12 search, button-group15 round button, the shared DataTable and ConfirmDialog, the sheet6 bottom sheet, the dashboard-modal2 share dialog used by link in bio, and link in bio's editor, block list and block views. The new pieces (the Pages list, the Connect-only blocks, the Share sheet, the detail page's More menu and the Preview top bar) go to you as a kit list for approval before each screens PR. Nothing visual is built before your OK.

## 7. Build order

1. **Guest page clean-up:** hide the Coming soon cards; add Create a free account and Contact the ministry; one Start reading button; the staging test mode.
2. **Connect page builder:** kit list first, then pages as their own items (migration), the editor reusing link in bio's blocks, and links that pick a page.
3. **Link detail page, Download and Publish:** the new layout and names.
4. **One list:** the campaign page uses the shared list; Create simplified; back links fixed.
5. **At activation (later):** switch Talk to someone on, after the collection gates and production migrations.

The marketing site's free account sign-up belongs to the marketing site work, not to these PRs.

## 8. Your decisions (13 Dec 2026)

1. **Coming soon:** hidden for guests until they work.
2. **Free account:** "Create a free account" from the Connect page and from the marketing site.
3. **Contact:** from the public email and phone, or a link.
4. **Staging:** the response form works in test mode (this changes the 13 Dec staging choice for Connect only).
5. **Connect page:** there is no beginner course yet. Each ministry creates whatever it wants on its Connect page, in its own section of the app (the page builder above). A course is built in the ministry's Courses section, with video or just text, and then placed on the Connect page.
6. **Other QR codes:** link in bio and newsletter QR codes stay in their own areas. Link in bio is in Public, with the website builder and blog later.
7. **Names:** Live, Paused, Draft, Ended; Replace code; Retire link.
8. **Scan counts:** a plain number per link, no visitor data.
9. **Response form:** fixed once the link is made.
10. **Campaign Connect page:** the shared list, filtered to the campaign.

Still open, with my proposed defaults: one page can serve many links; no Giving block on Connect pages; the wizard step 7 renames.
