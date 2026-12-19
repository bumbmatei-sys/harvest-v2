# First-run onboarding (Personal and Ministry), 19 Dec 2026

Source: the founder's mockup `docs/design/reference/onboarding/onboarding-reference.html` ("Use everything as in the layout. No exception."). Built on the real flows; nothing is a demo.

## Flow
`/welcome` (signed-out visitors from `/`) → Welcome (two choice cards, "I already have an account") → Tour (5 Personal or 6 Ministry slides, step dots, Skip, swipe and arrow keys) → Email → six-digit code (the same email-code sign-in as `/sign-in`) → Email verified (moves on by itself after 950 ms) → Profile (saved to the account) → Personal: goal, then the real page for it · Ministry: type, name and time zone, goal, plan (View plans shows Coming soon), then the ministry is created (POST /api/workspaces) and opens the real create screen of the goal, or Home.

Only first-run people see it. A signed-in person with a finished profile or any ministry goes to their normal Home; "Get started" with an existing account signs in to the Home and never overwrites the profile. A signed-in person whose profile is pending resumes at the Profile step (`/account/onboarding`, which "Finish setup" also opens for a skipped profile). HARVEST_UNIFIED_NAV only chooses the menu of the Home the person lands on.

## Mapping decisions (no migration; 0257 stays unused)
- Types: Church → church · Evangelist and Missionary → evangelist_missionary · Ministry / nonprofit → ministry_nonprofit · Christian creator → creator · Other → no type.
- Goals open a create path of the phone create menu registry (`phoneCreateKinds`), shown only when the new owner can see it: Add contact → People create · gathering → /events/new · community → Communities create · outreach project, mission trip, project → /campaigns/new · response form → /crm/forms/new · fundraiser → Fundraising create · course → /products/new/course · resource → /products/new/download · Draft a post → /social/compose. No local draft form.
- No screen yet, so the goal opens Home: Record a gift, Schedule a follow-up, Organize volunteers; Personal: Find a local church, Find opportunities to serve (free Home).
- Free plan copy equals `planCatalog.free` (unit test).

## Not shipped (mockup scaffolding)
Preview code 123456 · Tap to fill; Simulated verification · No email sent; Restart preview / Restart onboarding preview; the "Your account" demo screen; the local draft screen; the demo personal landing (example church / verse card). There is no existing non-production code-fill in the sign-in UI, so there is none here.

## Differences from the mockup
- Text under 12px is 12px (badges, cover labels, the footer note); the app font replaces Inter; the shared Harvest wheat mark replaces the mockup's pixel wheat.
- The Profile step has no back arrow (the mockup's goes to its demo screen); the person is already signed in.
- The code screen's centred block sits lower by the height of the removed preview-code line.
- Resend waits 60 s (the server's sign-in code cooldown, `otpPolicy.cooldownSeconds`), the mockup's demo waits 30 s.
- Languages: the app supports English only, so English is the one option.
- Added copy the mockup has no state for: could not send the code, new code on its way, could not save the profile, could not create the ministry.
- Cover art and avatar colours are `--ob-art-*` / `--ob-avatar-*` tokens (the mockup's own in Original).
