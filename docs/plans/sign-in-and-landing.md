# Sign-in page and first screen plan

13 December 2026. Direction only: this plan approves no build, migration or deployment; each PR below still needs its kit approval list, independent review and screenshots. Founder decisions behind it: [13 Dec 2026, sign-in](../decisions/2026-12-13-sign-in-founder-decisions.md). Read from main at `1d274a4` on 13 Dec 2026.

Sign-in becomes one calm screen with the gold wheat, an email field and a six-digit code, with no theme controls. After sign-in nobody sees a list of ministries: each person lands on the one place that is theirs, and a person with no plan lands in the free app with a way to get a plan.

**The desktop sign-in layout waits on Matei's screenshots (G1).** Everything else in this plan is settled.

## Summary

**Changes**

- Sign-in page: new layout, the pixel wheat logo, clearer code step and errors, the Day/Night switch and theme dropdown removed.
- One landing rule after sign-in, replacing the Your ministries screen at `/workspaces`.
- Before a plan is bought: no ministry, no ministry-type question; getting a plan leads to plans, checkout (5-day free trial) and a one-screen ministry setup.
- Logo everywhere: the plain gold wheat inside the app; the blue tile as the installed app icon and the browser tab icon for everyone.

**Stays as it is**

- Email code only ([ADR 0002](../decisions/0002-better-auth-email-code.md)): six digits, 10 minutes, 5 tries, 60 seconds between codes, 5 an hour, 20 a day. No passwords, no Google or Apple sign-in.
- The same code creates a free account for a new email, as today.
- Safe return paths (`next`) for communities, Discover, courses and products, invitations and account deletion.
- HC-08 free-account onboarding (name, language, city) for new free accounts.
- The ministry invitation flow and the Connect claim flow.

### Overlap with the Settings plan (PR #566)

| Item | Settings plan #566 | This plan |
| --- | --- | --- |
| Your ministries and Create a ministry | Removes them in its clean-up PR | Adds the landing rule that replaces them; uses the same PR |
| Storage button | Removes it with that screen | Same removal, no extra work |
| Ministry type | Comes from the plan; read-only in Ministry details | Same; the setup screen after checkout never asks it |
| Ministries you help as staff | You > Ministries in Settings | The landing rule picks which one opens; the switcher still lists them |
| Day/Night and themes | Move to Settings > Appearance | Removed from the sign-in page; the page follows the device |
| Plan and billing | Owners only, after the Dodo sandbox | Getting a plan and checkout feed into it |
| One account owns one ministry | May need a database rule (its PR 4) | Relies on the same rule; no second migration |

Build the landing rule together with #566's clean-up PR 1, so `/workspaces` is never left without a replacement.

## How it works today

Today every sign-in without a return path ends on Your ministries, and anyone can create a ministry there with a type question and no plan.

| Piece | Today | File |
| --- | --- | --- |
| Sign-in page | Card with a lucide wheat icon and the word Harvest, Day/Night and theme controls in the top corner, email field, then six code boxes with Resend and Change email | `src/app/sign-in/page.tsx`, copy under `AppSignInPage` in `messages/en.json` |
| Where sign-in sends you | A safe `next` path if there is one; `/account/welcome` with `?personal=1`; the Connect claim with `?connect=1`; otherwise `/workspaces` | `src/app/sign-in/page.tsx` |
| App start | `/` redirects to `/workspaces`; the installed app starts at `/` | `src/app/page.tsx`, `src/app/manifest.ts` |
| Your ministries | Cards for every ministry you belong to, each with Open and a Files (Storage) button, plus Create a ministry with name and ministry type | `src/app/workspaces/page.tsx`, `workspace-form.tsx`, `audience-field.tsx` |
| Links to it | Sidebar Workspaces link and logo, switcher's Your ministries and Create ministry, the free app menu's Ministry row, access-denied pages | `app-shell.tsx`, `ministry-switcher.tsx`, `free-account-menu.tsx`, `access-state.tsx` |
| Free app Home | `/account/welcome`; a new free account is sent to `/account/onboarding` first | `src/app/account/welcome/page.tsx` (HC-08) |
| Ministry invitation | Link opens `/invitations/accept`, signs in if needed, Accept, then Open ministry | `ministry-invitation-accept.tsx` |
| Ministry Home | Exists for each ministry | `src/app/workspaces/[tenantId]/home` |
| Billing | Placeholder only; no plans, checkout or entitlement | [ADR 0005](../decisions/0005-dodo-placeholder.md) |
| Logo files | lucide `Wheat` icon in 9 screens; `public/brand/harvest-logo.png`; PWA icons `icon-192.png` and `icon-512.png` | New concepts in `docs/design/reference/harvest-logo-concepts/` |

The new logo exists only as large raster concepts (blue, cream and red tiles, and the gold wheat with a glow on black). There is no transparent wheat on its own and no vector version yet.

## The new sign-in page

One page at `/sign-in`, two steps (email, then code), no theme controls, and the gold wheat as the only picture.

### Layout

- **Desktop (1024px and up):** set from Matei's screenshots, to follow (G1: not a split screen). Until they arrive, only the rules hold: Studio Admin style, the shell canvas colour, the shared `shadow-soft` card, Harvest type scale, the gold wheat at the top.
- **Phone:** the form only, full screen like a native app. The gold wheat (64px) and the word Harvest sit at the top, the form below, the primary button reachable by the thumb. Every control 44px tall, no card border, safe areas respected.
- **Tablet:** the phone layout, centred, unless the screenshots say otherwise.
- **Day and night:** the page follows the device's setting. Appearance is saved to the account (13 Dec), and nobody is signed in yet, so there is nothing else to follow.
- **Footer:** small Privacy and Terms links, once those pages exist.

### Logo

- The plain gold wheat with no tile and no glow, from a cleaned, transparent version of `wheat-mark-glow.png`.
- The same mark replaces the lucide wheat in the app shell, the free app header, the community shell, Discover, the staff frame and Coming soon.
- The blue tile is used only for the installed app icon and the browser tab icon (G6).

### Copy (English; every string goes through the message catalogue)

| Place | Step 1: email | Step 2: code |
| --- | --- | --- |
| Title | Sign in to Harvest | Check your email |
| Line under title | Use your email. We'll send you a code. | We sent a 6-digit code to name@example.com. |
| Field | Email | Code (six boxes) |
| Primary button | Continue | Sign in |
| Other actions | none | Use a different email (link in the line above); Send a new code (shows a countdown, Send a new code in 0:42, until the 60 seconds pass) |
| Context line (only when there is one) | Sign in to accept your invitation · Sign in to join this community · Sign in to continue | same |

The same code creates a free account for a new email, so there is no separate Create account page and no sign-up wording.

### The code step

- Six boxes, numbers only, paste a whole code, phone keyboards offer the code from the email (`one-time-code`).
- The code signs in on its own when the sixth digit is typed; the Sign in button stays (G8).
- The email stays visible in the line, never as an editable field. Use a different email goes back to step 1 with the field filled.
- Focus goes to the first box when the step opens; screen readers hear the status line.
- Refreshing the page goes back to step 1 (the code is still valid for its 10 minutes).

### Errors

One error at a time, shown under the field it belongs to, in plain words, never naming the email provider.

| When | Message | What the page does |
| --- | --- | --- |
| Email is not an email | Enter a valid email address. | Stays on step 1 |
| Code could not be sent | We couldn't send your code. Try again. | Stays on step 1, button enabled |
| No connection | You're offline. Check your connection and try again. | Keeps what was typed |
| A new code asked for within 60 seconds | You can ask for a new code in 0:42. | Countdown on the button |
| Too many codes (5 an hour, 20 a day) | Too many codes asked for. Try again later. | Button disabled; no time promised the server doesn't give |
| Wrong code | That code isn't right. Check it and try again. | Clears the boxes, focus to the first box |
| Five wrong tries | Too many tries. Send a new code. | Boxes disabled, Send a new code highlighted |
| Code expired (10 minutes) | That code has expired. Send a new one. | Same as above |
| Session already open | (no message) | Goes straight to the landing rule |

### Goes

- The Day/Night switch and theme dropdown in the top corner.
- The Card with the lucide wheat and the long help line, replaced by the shorter lines above.
- `?personal=1` as a way to decide the landing page; the landing rule decides it (the parameter keeps working for old links).

## Where each person lands after sign-in

One server rule decides the landing page, used by sign-in, by `/`, by the installed app's start and by the old `/workspaces` address, so they always agree.

### The rule, checked in this order

1. **A safe return path** (`next`): an invitation, a community, a course or product, Discover, account deletion. Go there. Unchanged from today.
2. **A Connect claim in progress** (`?connect=1`): the claim page. Unchanged.
3. **A ministry to open:** the ministry's Home, trimmed to the person's role. Which ministry: the one they had open last; the first time, the ministry they own; with no owned ministry, the one they joined most recently (G2).
4. **No ministry:** the free app Home (`/account/welcome`). A brand-new free account sees the short setup first (HC-08), which they can skip.

### Who lands where

| Person | Lands on | Notes |
| --- | --- | --- |
| Owner of a ministry | Their ministry's Home | Every module their plan includes. The switcher lists other ministries they help |
| Staff of another ministry (admin, member, viewer, collaborator), owning none | That ministry's Home | Only the areas their role and per-area access allow. Several ministries: the last one opened |
| Owner who also helps another ministry | The ministry they had open last | First time: their own. Switching ministries is in the switcher and in Settings > Ministries (#566) |
| Invited person, first time | The invitation page, then Accept, then Open ministry, then that ministry's Home | Unchanged flow; the sign-in page shows Sign in to accept your invitation. If they have no plan, nothing about plans is shown |
| Campaign guest | The campaign invitation they followed | Later sign-ins: the campaign they are a guest on, not a ministry Home |
| Free app user (communities, courses, Bible, Connect) | Free app Home | Setup first if new. Phone: the free app's Home tab and dock |
| Someone with no plan who wants a ministry | Free app Home, with Get a plan in the account menu | See "Before a plan is bought" |
| Staff whose ministry was deleted or who were removed | Free app Home | No error page |

### Phone and the installed app

- One installed app with the blue icon for everyone. It opens to the same landing rule.
- A person with a ministry gets the ministry app's Home tab; a person without one gets the free app's Home tab. The account menu keeps a row to move between the ministry and the free app, as in the Harvest Mobile prototype.

### What changes in code

- A new server helper, for example `landingPath(user)`, used by `/`, `/sign-in` after the code, `/workspaces` and the access-denied pages' back links.
- `/workspaces` becomes a redirect through that helper, so old links and bookmarks still work.
- The sidebar Workspaces link and logo, the switcher's Your ministries and Create ministry, and the free app menu's Ministry row stop pointing at `/workspaces` (removed in #566's clean-up PR, re-pointed here).
- Remembering the last ministry opened needs one small per-account value. If it can't live in an existing per-account settings record, it takes the next free migration number at build time.

## Before a plan is bought

An account with no plan is a free account: it uses the free app and owns no ministry. A ministry only exists after a plan is bought, and its type comes from that plan, so nobody is asked what kind of ministry they are.

### What a free account sees and can do

- The free app: Home, communities, courses and products (all free for now), the Bible, Discover, notifications, their profile and Settings > You (#566).
- Ministries they were invited to as staff, if any.
- **Get a plan** from the free account (G5): one row in the account menu (phone and desktop) and one card at the bottom of the free Home. Nothing else nags them.

### Getting a plan

1. **Plans:** the plans page lists the plans; each plan names its ministry type (Church, Ministry or nonprofit, Evangelist or missionary). The plan list itself is still to be decided (it also blocks #566's Plan and billing).
2. **Checkout:** the billing provider's own checkout page (Dodo for subscriptions). Every plan starts with a **5-day free trial**; the card is taken at checkout (G4). Harvest never shows card fields. The checkout carries the account, so payment is tied to the person who started it.
3. **Coming back:** a short Setting up your ministry screen while Harvest waits for the provider's confirmation. Only that confirmation creates the ministry, never the return trip alone.
4. **Name your ministry:** one screen with the ministry's name, right after checkout (G7). Time zone is taken from the device and can be changed later; logo and everything else live in Settings > Ministry details.
5. **Their new ministry's Home.** From now on the landing rule opens it.

If checkout is cancelled or fails, they go back to the plans page and nothing is created. If they leave during step 3, the ministry still appears once the confirmation arrives, and the next sign-in opens it.

People can also start on the marketing site (theharvestos.com): it sends them to buy a plan, through this same sign-in page and then the plans page (G5).

### Rules that hold

- One account owns one ministry (12 Dec). A second ministry needs another account (G3), so an account that already owns one doesn't see Get a plan.
- Being invited as staff never needs a plan.
- No ministry type field anywhere outside the plan; Ministry details shows it read-only (#566).
- Ministry deletion cancels the plan and erases the data after 30 days (#566); the owner then lands on the free Home.

### Until billing exists

The Dodo sandbox and the plan list aren't ready, so checkout can't run yet. Until it can:

- The Create a ministry form goes for everyone (#566 PR 1).
- Staging and local test accounts get ministries through a Harvest staff tool or seed script that sets the type directly, so testing goes on.
- Ministries created before this change stay as they are, including test accounts that own several.

## Build order, kit list and checks

Four PRs, each with an independent review, tests and screenshots of desktop and phone in day and night. The kit items below are proposals for the approval list; nothing visual is built until Matei approves them.

### Suggested PRs

1. **Landing rule (with #566 PR 1):** the server helper, `/` and `/workspaces` redirects, re-pointed links, last ministry remembered. Removals and redirects only, so no kit list.
2. **Logo assets:** a transparent gold wheat (no glow) cut from `wheat-mark-glow.png` at 1x, 2x and 3x, ideally traced to SVG since it is pixel art; blue tile app icons at 192, 512, maskable 512 and Apple touch 180; the blue tile browser tab icon. Swap the lucide wheat in the 9 screens for one shared logo component. Changes no layout, so no kit list.
3. **Sign-in page:** the layout, copy, code step and errors above. Waits on Matei's desktop screenshots, then the kit approval below.
4. **Getting a plan:** plans page, Setting up your ministry and Name your ministry. Waits on the Dodo sandbox and the plan list; needs its own kit approval.

### Kit approval list (proposed, not approved)

Preview links are `https://shadcnuikit.com` plus the item's registry `href`.

| Screen | Kit item | Preview | Used for | Alternatives | Harvest piece reused |
| --- | --- | --- | --- | --- | --- |
| Sign-in, desktop | To be chosen from Matei's screenshots (G1) | none yet | The desktop layout | `signin-form1` (centred form), `signin-form3` (card over a photo); `signin-form2` (split) was declined | `Input`, `Button`, `Field` |
| Code step | `dashboard-modal26` | [modal dialogs](https://shadcnuikit.com/blocks/dashboard-ui/modal-dialogs) | Its layout only, shown in the page, not a dialog: the email in the line with a change link, code slots, resend link | `input-otp1`, `input-otp2` ([input OTP](https://shadcnuikit.com/components/input-otp)) | Existing `ui/input-otp.tsx` (six slots, not the item's four) |
| Setting up and Name your ministry | `onboarding-screen3` | [onboarding screens](https://shadcnuikit.com/blocks/dashboard-ui/onboarding-screens) | Full-page step with the brand header; one question (the name) | `onboarding-screen1`, `onboarding-screen5` | `WorkspaceForm` without the ministry type field |
| Plans page | `pricing14` | [pricing tables](https://shadcnuikit.com/blocks/marketing/pricing-tables) | Plan cards with Monthly and Annual tabs, one card per plan | `pricing2`, `pricing13` (has a free trial button) | none |

### Checks for each build PR

- Unit tests for the landing rule: every row of "Who lands where", including unsafe `next` paths being ignored.
- Browser tests: email, code, landing for an owner, a staff member, a free account, an invited person; every error above with the email provider mocked (ADR 0002: no real email in tests).
- Axe accessibility, no sideways scroll at 390, 768 and 1440px, 44px tap targets on phones.
- Screenshots on desktop and phone, day and night, for each new screen.

### Not in this plan

- The Settings area itself (#566), the ministry page and link in bio (#568), the CRM plan (#567).
- Billing internals (webhooks, entitlements, invoices), which need their own PRD once the Dodo sandbox exists.
- Marketing site pages other than the link that sends people to buy a plan.
- Passwords, social sign-in or passkeys (ADR 0002 stays).

## Decisions (13 Dec 2026)

Matei answered all eight questions on 13 Dec 2026; see the [decision record](../decisions/2026-12-13-sign-in-founder-decisions.md). The desktop sign-in layout waits on his screenshots.
