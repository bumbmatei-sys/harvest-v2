# Founder feedback from the test site, 26 December 2026

The founder tried the rebuilt app on the test site (Android phone, installed app, dark theme) and reported the points below. This is the work list for whoever continues, Codex included. Each point is approved by the founder unless it says "drawing first".

**Before starting a point:** look for an open pull request or a pushed `claude/` branch for it; builders began most of these the same evening. Continue that branch instead of starting again.

Rules that stay in force: `CLAUDE.md`, one shared fix instead of copies, existing components and look only, light and dark, phone and computer, tests never skipped or loosened, a review by someone other than the writer, no merge without green checks. No live app, real payments or messages to other people.

## Must be right first

- [ ] **1. New things appear only after a refresh.** After creating something, many lists do not show it. Found in the code: no route or server action calls `revalidatePath` or `revalidateTag`; about 25 components send a POST and then `router.push` without a refresh (among them `campaigns/start-campaign`, `campaigns/campaign-wizard`, `crm/company-form`, `crm/forms/form-new`, `crm/forms/forms-list`, `communities/create-community-dialog`, `catalog/catalog-editor`, `blog/blog-list`, `newsletter/campaigns-list`, `events/event-builder`, `quick-create/*`, `calendar/personal-calendar`). Likely cause, still to be proven: the browser's kept page is shown again, or a list keeps its rows in its own state. Wanted: one fix at the root, also for rename, delete, archive and status, without switching off kept pages altogether, and a test over every kind of thing.
- [ ] **2. Link in bio: sections missing on the live page.** The published page had five sections (message, giving, articles, contacts, about), none hidden, but visitors saw only giving and articles. Sections without content are dropped without a word. Wanted: the builder says on the section itself why visitors do not see it, with one tap to fix it; find out why the message section is dropped; the preview shows what visitors see; changes that are not published yet are clearly marked, and leaving with unpublished changes says so once.
- [ ] **3. Slow, and not smooth between pages.** (Started in #1168, Calendar first, with numbers.) The first answer takes 0.6 to 1.2 seconds on the test site with one person. The database there now has 0.5 to 2 compute units, so the rest is the app. Wanted: count the reads that wait for each other per page change, join repeated session, role and scope reads (also the staff role read from #1164), show the new page's outline at once, a calm transition. Goal: a warm page change under 500 ms. Measure before and after.
- [ ] **4. The back arrow goes in circles.** Create a project, press back (list), press back again: the project opens again. `PhoneBackButton` in `src/components/phone-nav/page-title.tsx` uses the browser history. Wanted: the arrow goes up a level (record, list, Home) everywhere; the phone's own back gesture never loops.

## Bottom bar and app menu (phone)

- [ ] **5. Gliding along the bottom bar.** Pressing and sliding a finger along the bar must move the highlight and open the place where the finger lets go, as it did before the new design. Ministry, personal and community bar. A short tap stays a tap; sliding away cancels.
- [ ] **6. Real glass on the bottom bar.** Today it has only a blur, a rim and a flat blue mark (`dock-look.ts`). Wanted: the approved Glisse glass (`src/components/ui/glass-selection.tsx`, `use-glass.ts`, `docs/ui-sources/glass.md`) on the bar, the round + and the moving mark. Check whether the effect is switched off on Android Chrome in the installed app. 60 frames a second, icons readable. Show the founder pictures first.
- [ ] **7. The button that opens all apps is too small.** Make it larger, at least 48 px to tap, nothing jumps at 360 px width.
- [ ] **8. Booking is called "More" in the app menu.** Give it its own name and icon. No tile may ever be called More; test it over the whole page registry (`compact-phone-navigation.ts`, `phone-apps.ts`).
- [ ] **9. The Browser cannot be found.** It is hidden inside Files. Give it its own tile, and make it easy to find in the computer's side menu and in search.
- [ ] **10. Proper iOS-style app icons, bigger. Drawing first.** One large rounded icon per app, clean gradient, bold filled white symbol, no dark card around it. Everywhere: app menu, the + menu, Find, Home favorites, Settings, computer. Our own drawings, never copies of Apple's or other companies' icons. Started in #1166. Two versions (simple and richer), dark and light; the founder chooses, then it is built as one shared component and one list.

- [ ] **22. The + button knows where you are.** In Forms, the way to make a new form sits hidden under the three dots; the founder could not find it. Wanted: the + menu starts with what belongs to the open app (Tasks: Task, Forms: Form, and so on), in its own highlighted place at the very top, clearly larger or on a colored card, then the rest of the list. With several fitting things (Finance: Gift and Expense) they stand together there. On Home nothing is highlighted. Found in the code: `create-menu.tsx` already receives `suggested`, but sorts it to the top only for the personal app (`personal ?` in the sort); in the ministry app it is only a small label far down the list. Check that every app in the menu has its own entry in `priority` (`compact-phone-navigation.ts`), with a test. Show the founder a picture before it is merged.

## Forms and newsletter

- [ ] **23. "Newsletter sign-up" as a form template, with a choice of list.** The founder found no such template in Forms and no way to choose which list people join. Found in the code: sign-up forms with a list setting already exist, but only under Newsletter (`/newsletter/forms`, `src/components/newsletter/signup-form-panels.tsx`, `src/components/crm/forms/form-settings.tsx`, `newsletter_signup_forms`). Wanted: a "Newsletter sign-up" template among the templates when making a new form, which creates that same existing kind of form (no second kind); the list is asked right there, one or more, with "New list" on the spot; it can be changed later in the form's settings; the form shows in the Forms list too. The same choice in the link in bio's newsletter section and in the + menu's Form. Keep the existing consent wording, the confirmation email and the plan limits. Test: someone signs up, confirms, and stands on exactly the chosen list.

- [ ] **24. The screen "Where should submissions be saved?" goes away.** It is an old-look page with two back arrows that asks, before there is a form, whether answers go to People, Organizations or a pipeline (`src/components/crm/forms/form-new.tsx`). Proposed to the founder on 26 December: remove the step. A new form opens the editor at once and saves answers to People, the usual choice; People, Organizations or a pipeline can be changed in the form's settings, in plain words and the new look ("Answers go to"), as long as no answers exist. A form made from inside a pipeline or an organization keeps that place by itself, and a template sets its own. A pipeline shows by its name only, not "Pipeline: Pipeline".

## Header, accounts and Home

- [ ] **11. The title at the top left opens a drawer only when there is something in it.** Tasks and Projects have one page, but the title opens the account switch. Wanted: arrow and drawer only with two or more pages this person may open (like Giving); otherwise plain text that cannot be pressed.
- [ ] **12. Switching accounts moves entirely under the profile picture**, in every app and on Home. Nothing from the old top-left menu may get lost.
- [ ] **13. Order of the profile picture menu:** Switch account, Settings, Harvest team (Harvest staff only), Help, Sign out.
- [ ] **14. "Harvest team" in that menu**, with a way back to the app. Built and reviewed in #1164. After it, the approved screens of #1125 (Home, Ministries, Team, History) still have to be joined to main with a new migration number.
- [ ] **15. Home shows the ministry's own logo, not the Harvest wheat.** Also in Switch account and the computer's side menu; initials when there is no logo. Check why a picture chosen in onboarding does not show: not used there, lost, or waiting for the file check. The wheat stays for Harvest itself.
- [ ] **16. A gray scroll line shows at the right edge of the phone screen.** Hide it on touch screens, also inside drawers such as the + menu.

## Help and addresses

- [ ] **17. The old Help page still opens** (17, 18 and 19 started in #1167) (`/account/help`: questions and an address only). Every way to Help opens the new, approved Help, and the profile picture menu gets a Help row. Look for other old `/account/*` pages that the new Settings replaced.
- [ ] **18. The old support address still shows.** In `cloudflare/staging.json` change `CF07_STAGING_SUPPORT_EMAIL` to `hello@theharvest.io` and `CF07_STAGING_REAL_EMAIL_FROM` to `Harvest Staging <noreply@mail.theharvest.io>`. That sending address is set up at Cloudflare and a real test email arrived on 26 December. Leave `CF07_STAGING_LEGACY_ORIGINS` as it is.
- [ ] **19. Bright blue bars at the top and bottom of the phone.** The installed app's `theme_color` is the brand blue. They follow the app's own header and page color, light and dark and per theme. The blue app icon stays.

## Onboarding

- [ ] **20. Your own profile picture in onboarding**, on the step with the name; today only a ministry picture can be chosen. Optional, with crop, change and remove; it shows in the header right after.
- [ ] **21. Swipe between the onboarding screens**, the page following the finger. Back always; forward only when Next would work, otherwise it springs back and shows what is missing. Next stays.

## Also open from the same evening

- U10-07: "Request a correction" in Settings, Privacy, Personal data. The last step of U10; may use migration 0427.
- #1163: a stricter test for the Points page title. Reviewed.
- The test site runs main `b36af627`; migration 0426 and later are not applied there yet. Apply the migrations first, then deploy with `cf-staging.yml`.
- When the points above are in main and on the test site, check each one there on a phone before telling the founder it is done.
