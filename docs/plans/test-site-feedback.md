# Founder feedback from the test site, 26 December 2026

The founder tried the rebuilt app on the test site (Android phone, installed app, dark theme) and reported the points below. This is the work list for whoever continues, Codex included. Each point is approved by the founder unless it says "drawing first".

**Before starting a point:** look for an open pull request or a pushed `claude/` branch for it; builders began most of these the same evening. Continue that branch instead of starting again.

Rules that stay in force: `CLAUDE.md`, one shared fix instead of copies, existing components and look only, light and dark, phone and computer, tests never skipped or loosened, a review by someone other than the writer, no merge without green checks. No live app, real payments or messages to other people.

## Must be right first

- [ ] **1. New things appear only after a refresh.** After creating something, many lists do not show it. Found in the code: no route or server action calls `revalidatePath` or `revalidateTag`; about 25 components send a POST and then `router.push` without a refresh (among them `campaigns/start-campaign`, `campaigns/campaign-wizard`, `crm/company-form`, `crm/forms/form-new`, `crm/forms/forms-list`, `communities/create-community-dialog`, `catalog/catalog-editor`, `blog/blog-list`, `newsletter/campaigns-list`, `events/event-builder`, `quick-create/*`, `calendar/personal-calendar`). Likely cause, still to be proven: the browser's kept page is shown again, or a list keeps its rows in its own state. Wanted: one fix at the root, also for rename, delete, archive and status, without switching off kept pages altogether, and a test over every kind of thing. (Started in #1171.)
- [ ] **2. Link in bio: sections missing on the live page.** The published page had five sections (message, giving, articles, contacts, about), none hidden, but visitors saw only giving and articles. Sections without content are dropped without a word. Wanted: the builder says on the section itself why visitors do not see it, with one tap to fix it; find out why the message section is dropped; the preview shows what visitors see; changes that are not published yet are clearly marked, and leaving with unpublished changes says so once.
- [ ] **3. Slow, and not smooth between pages.** (Started in #1168, Calendar first, with numbers.) The first answer takes 0.6 to 1.2 seconds on the test site with one person. The database there now has 0.5 to 2 compute units, so the rest is the app. Wanted: count the reads that wait for each other per page change, join repeated session, role and scope reads (also the staff role read from #1164), show the new page's outline at once, a calm transition. Goal: a warm page change under 500 ms. Measure before and after.
  - Measured on 27 December, main, production build on a computer slowed 4 times with 150 ms of network delay, phone width (the test site waits longer). Nothing answers the tap at once: the old page stays 230 to 850 ms, the new one is complete after 820 to 1,200 ms. Bottom bar taps get no page outline at all (`route-skeleton.tsx` leaves them out); the others wait at least 225 ms for one, it is almost invisible in light and does not have the page's shape; from the app menu the screen is blank for 200 to 300 ms. There is no transition.
  - In this order: (a) answer the tap at once: pressed look on tabs, tiles and rows, the highlight and the title move on tap, the app menu closes at once; (b) show the outline for bottom bar taps too, right away, visible in light; (c) fade the new page in, about 150 ms. Measure again after each.
- [ ] **4. The back arrow goes in circles.** Create a project, press back (list), press back again: the project opens again. `PhoneBackButton` in `src/components/phone-nav/page-title.tsx` uses the browser history. Wanted: the arrow goes up a level (record, list, Home) everywhere; the phone's own back gesture never loops. (Built in #1174, in review. Still with the browser's history there: course share header, author and legal pages.)

## Bottom bar and app menu (phone)

- [ ] **5. Gliding along the bottom bar.** Pressing and sliding a finger along the bar must move the highlight and open the place where the finger lets go, as it did before the new design. Ministry, personal and community bar. A short tap stays a tap; sliding away cancels.
- [ ] **6. Real glass on the bottom bar.** Today it has only a blur, a rim and a flat blue mark (`dock-look.ts`). Wanted: the approved Glisse glass (`src/components/ui/glass-selection.tsx`, `use-glass.ts`, `docs/ui-sources/glass.md`) on the bar, the round + and the moving mark. Check whether the effect is switched off on Android Chrome in the installed app. 60 frames a second, icons readable. Show the founder pictures first.
- [ ] **7. The button that opens all apps is too small.** Make it larger, at least 48 px to tap, nothing jumps at 360 px width. (Built in #1175, in review. #1166 also changes the size of the icons in this menu: join them.)
- [ ] **8. Booking is called "More" in the app menu.** Give it its own name and icon. No tile may ever be called More; test it over the whole page registry (`compact-phone-navigation.ts`, `phone-apps.ts`).
- [ ] **9. The Browser cannot be found.** It is hidden inside Files. Give it its own tile, and make it easy to find in the computer's side menu and in search.
- [ ] **10. Proper iOS-style app icons, bigger. Drawing first.** One large rounded icon per app, clean gradient, bold filled white symbol, no dark card around it. Everywhere: app menu, the + menu, Find, Home favorites, Settings, computer. Our own drawings, never copies of Apple's or other companies' icons. Started in #1166. The founder saw two versions and prefers B (small colored drawings), changed like this: a dark tile in dark mode, not white (white with a fine rim in light mode); vivid, punchy colors like iOS; and a much softer, rounder tile with curved sides, like most icons on their phone's home screen, not the squarer one. New pictures go to the founder; once approved, then it is built as one shared component and one list.

- [ ] **22. The + button knows where you are.** In Forms, the way to make a new form sits hidden under the three dots; the founder could not find it. Wanted: the + menu starts with what belongs to the open app (Tasks: Task, Forms: Form, and so on), in its own highlighted place at the very top, clearly larger or on a colored card, then the rest of the list. With several fitting things (Finance: Gift and Expense) they stand together there. On Home nothing is highlighted. Found in the code: `create-menu.tsx` already receives `suggested`, but sorts it to the top only for the personal app (`personal ?` in the sort); in the ministry app it is only a small label far down the list. Check that every app in the menu has its own entry in `priority` (`compact-phone-navigation.ts`), with a test. Show the founder a picture before it is merged.

## Forms and newsletter

- [ ] **23. "Newsletter sign-up" as a form template, with a choice of list.** The founder found no such template in Forms and no way to choose which list people join. Found in the code: sign-up forms with a list setting already exist, but only under Newsletter (`/newsletter/forms`, `src/components/newsletter/signup-form-panels.tsx`, `src/components/crm/forms/form-settings.tsx`, `newsletter_signup_forms`). Wanted: a "Newsletter sign-up" template among the templates when making a new form, which creates that same existing kind of form (no second kind); the list is asked right there, one or more, with "New list" on the spot; it can be changed later in the form's settings; the form shows in the Forms list too. The same choice in the link in bio's newsletter section and in the + menu's Form. Keep the existing consent wording, the confirmation email and the plan limits. Test: someone signs up, confirms, and stands on exactly the chosen list.

- [ ] **24. The screen "Where should submissions be saved?" goes away.** It is an old-look page with two back arrows that asks, before there is a form, whether answers go to People, Organizations or a pipeline (`src/components/crm/forms/form-new.tsx`). Approved by the founder ("Yes. That's the way to go"): remove the step. A new form opens the editor at once and saves answers to People, the usual choice; People, Organizations or a pipeline can be changed in the form's settings, in plain words and the new look ("Answers go to"), as long as no answers exist. A form made from inside a pipeline or an organization keeps that place by itself, and a template sets its own. A pipeline shows by its name only, not "Pipeline: Pipeline".

- [ ] **25. Form editor on the phone.** Build, Settings and Preview stay at the top while scrolling and lie over the text. They get their own solid bar that content scrolls under, below the page header. The editor also has no back button: add the usual header with the back arrow and the form's name.
- [ ] **26. A way back everywhere.** Go through every full-screen page, editor and creation flow in all three apps, phone and computer; each has exactly one back button or close button that goes up a level (point 4). Protect it with one test over the page list.

## Bible

- [ ] **27. Bible versions page.** The content touches the header; move it down with the same space as other pages. Check every other page with this header for the same mistake.

## Church and minister pages

- [ ] **28. The ministry drawer in the directory.** The name stands next to the logo, not below it.
- [ ] **29. The church's public page** (`src/components/churches/church-page.tsx` and the public ministry page). Remove the Give button at the top (the one in the bottom bar stays) and the Harvest icon at the top left; give the page proper, even spacing; the Follow / Following button becomes smaller, in the app's normal round button shape and color; the line that runs through the section buttons goes. The founder sees layout problems, so look at the whole page at 360, 390 and 430 px, light and dark, and show pictures before it is merged.
- [ ] **30. No map in the directory.** The map is built but not switched on for the test site: `CF07_STAGING_MAP_FILE` in `cloudflare/staging.json` is empty. Put the prepared map file in the test site's map storage and set the name; then check list and map on the phone. While no map is available, the location button must still make sense or stay hidden.

## Personal app

- [ ] **31. The directory.** "Churches" is called **Directory**. Its title drawer at the top left holds Churches and Ministers; both leave the three-dots menu.
- [ ] **39. Empty directory.** "No churches listed yet" and "No ministers listed yet" show no picture on the test site. In the code, `churches-screen.tsx` uses the small `EmptyState` with only an icon; `minister-directory.tsx` already names the picture `emptyPeople`, so check whether it shows on the phone. Give each the approved empty design, like "A free day" in the calendar: a picture from the existing drawing set in the middle, a short title, one line, and a button that helps (for example "Invite your church"). Also for Following without anyone, and for a search or filter without results (button "Clear filters"). Light and dark. Then go through every list in all three apps and give any other bare empty text the same design. (Started in #1172.)
- [ ] **32. The title and the profile picture open the same drawer.** The account drawer opens only from the profile picture (with points 11 and 12).
- [ ] **33. Discover has no title drawer.** Everything in it is already in the filters. Plain title.
- [ ] **34. Settings is not a tile in the app menu of the bottom bar.** It lives under the profile picture, in both apps.
- [ ] **35. The new app icons in the personal app too,** also for the marks in Bible, Saved (note, highlight, bookmark), with point 10.
- [ ] **36. Prayer leaves the personal app for the launch; it stays in communities.** Decided by the founder on 27 December. Take out the tile, the Library entry, the + entry, Find and the page `/account/prayer` (an old link leads to Home or the person's communities, no dead end). Nothing is deleted: prayers people already wrote stay private, stay in their data download, and never become visible to others. Check that prayer requests inside a community work well on the phone. An open prayer page for all free users, with a "Prayed" button and requests that erase themselves after 30 days, is an idea for after the beta, because someone has to watch it.

- [ ] **37. The ministry's Calendar and Events look like the personal calendar** (phone). The founder likes the personal calendar (`src/components/calendar/personal-calendar.tsx`, `week-view.tsx`): month name with arrows and Today, a strip with the seven days, Day / Week, the chosen day below, and a calm picture on a free day. Use the same shared pieces in the ministry app's Calendar and Events; no second copy. The ministry's own functions stay (filters, who may see what, making and repeating events). Send pictures before it is merged.
- [ ] **38. No personal events in the personal app.** Take "Personal event" out of the + menu and the "New event" form out of the calendar (`navigation.ts`, `personalEvent`). The calendar stays and shows events the person has joined, serving, bookings and reminders; its + makes a reminder, and the free day says "Add a reminder." Personal events that already exist stay visible and can be deleted by their owner.

## Header, accounts and Home

- [ ] **11. The title at the top left opens a drawer only when there is something in it.** Tasks and Projects have one page, but the title opens the account switch. Wanted: arrow and drawer only with two or more pages this person may open (like Giving); otherwise plain text that cannot be pressed. (Started in #1170.)
- [ ] **12. Switching accounts moves entirely under the profile picture**, in every app and on Home. Nothing from the old top-left menu may get lost. (Started in #1170.)
- [ ] **13. Order of the profile picture menu:** Switch account, Settings, Harvest team (Harvest staff only), Help, Sign out.
- [x] **14. "Harvest team" in that menu**, with a way back to the app. Merged in #1164 (now below Help; point 13 sets the order). After it, the approved screens of #1125 (Home, Ministries, Team, History) are joined to main in that pull request (migration 0428), but its database tests, browser tests and screenshots must still run, after #1169 (0427).
- [ ] **15. Home shows the ministry's own logo, not the Harvest wheat.** Also in Switch account and the computer's side menu; initials when there is no logo. Check why a picture chosen in onboarding does not show: not used there, lost, or waiting for the file check. The wheat stays for Harvest itself. (Started in #1170.)
- [ ] **16. A gray scroll line shows at the right edge of the phone screen.** Hide it on touch screens, also inside drawers such as the + menu. (Started in #1170.)

## Help and addresses

- [ ] **17. The old Help page still opens** (17, 18 and 19 started in #1167) (`/account/help`: questions and an address only). Every way to Help opens the new, approved Help, and the profile picture menu gets a Help row. Look for other old `/account/*` pages that the new Settings replaced.
- [ ] **18. The old support address still shows.** In `cloudflare/staging.json` change `CF07_STAGING_SUPPORT_EMAIL` to `hello@theharvest.io` and `CF07_STAGING_REAL_EMAIL_FROM` to `Harvest Staging <noreply@mail.theharvest.io>`. That sending address is set up at Cloudflare and a real test email arrived on 26 December. Leave `CF07_STAGING_LEGACY_ORIGINS` as it is.
- [ ] **19. Bright blue bars at the top and bottom of the phone.** The installed app's `theme_color` is the brand blue. They follow the app's own header and page color, light and dark and per theme. The blue app icon stays.

## Onboarding

- [ ] **20. Your own profile picture in onboarding**, on the step with the name; today only a ministry picture can be chosen. Optional, with crop, change and remove; it shows in the header right after. (Built in #1173, in review.)
- [ ] **21. Swipe between the onboarding screens**, the page following the finger. Back always; forward only when Next would work, otherwise it springs back and shows what is missing. Next stays. (Built in #1173, in review.)

## Also open from the same evening

- U10-07: "Request a correction" in Settings, Privacy, Personal data. The last step of U10; may use migration 0427.
- After #1173: `src/components/home/community-rows.tsx:16` uses the person's avatar for communities (seen only with the earlier menus switched on); and when the profile picture fails to save after Continue, say so. Watch `onboarding-first-run:319` and `onboarding-u09:55`, which failed once and then passed.
- Unstable test: `tests/e2e/event-checkin.spec.ts:349` reads the browser's storage while the sign-in page is still loading after sign-out ("Execution context was destroyed"). Let the reading be tried again until the page stands still; the check itself stays as strict.
- The test site runs main `b36af627`; migration 0426 and later are not applied there yet. Apply the migrations first, then deploy with `cf-staging.yml`.
- When the points above are in main and on the test site, check each one there on a phone before telling the founder it is done.
