# Someone new arrives, and using the app by keyboard

Walked on 26 December 2026 on `ui-rework` `8d1863e6` by the design reviewer: ten shared links signed out on a phone, then sign-in with a new address; keyboard only at 1440 px. Tick a line with its PR.

## Before `main`

- [ ] 1 Event: "Sign in to RSVP" ends on Home, the event and the answer are lost (`src/lib/sign-in-destination.ts`): #1075
- [ ] 2 Ministry page: "Follow" ends the same way: #1075
- [ ] 3 The QR landing never names the ministry
- [ ] 4 A public article doesn't show the ministry's name

## End list

- [ ] 5 After closing with Escape these windows lose the place on the page: Search, Notifications, Blog settings, Blog "New", Docs "New folder", "New newsletter", "Record permission"
- [ ] 6 "Sign in to RSVP" and "Follow" are pale while other main buttons are blue
- [ ] 7 After signing in the person presses the same button again (Join, Start for free, Get it for free)
- [ ] 8 The form's browser tab says only "Form"
- [ ] 9 The product page has its title twice as main heading
- [ ] 10 No visible keyboard ring: article title and text, Volunteers "Shifts", Home "Pinned", a person's Activity tab
- [ ] 11 QR landing at 320x568: "Browse resources" is partly below the edge

Kept: an invitation says who it is from only after signing in (privacy).

Good: invitation, community, course and product return to the same page after sign-in; all ten pages fit phones down to 320 px; person, project, event and article can be made by keyboard only.

Not covered: dark mode on this walk, the on-screen keyboard, publishing an event by keyboard, Giving, Connect, Organizations.
