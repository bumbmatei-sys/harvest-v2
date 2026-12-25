# Book a meeting

Approved by the founder on 25 December 2026 ("Yes, I approve the booking screens and emails"; "draw the booking screens now, build it after the merge"). **Build it after `ui-rework` is merged into `main`, first in line. Not before.** Synthetic data only.

Open `booking.html?s=<screen>`, with `&theme=dark` for dark.
- Visitors: `page` (the block), `day`, `who`, `call` (phone meetings also ask for a number), `done`, `vdone` (video), `change`, `none`, `dbook` (computer).
- The team: `block`, `list`, `one`, `kinds`, `kind`, `vkind` (video), `times`, `dlist`, `dkind` (computer).
- Emails: `email-booked`, `email-soon` (day before), `email-video` (one hour before), `email-admin`; `phone` and `desk`, light and dark. The team member gets the same reminders.

## First version
Free meetings with one person of the team. Later: paid meetings, groups, sharing out across a team, a new video link per booking, busy times from connected Google or Outlook calendars.

## Rules
- **Never two bookings for one time.** The database refuses overlapping bookings of one team member, breaks included; two people tapping at once: one gets the time, the other sees the free times again. A double tap makes one booking.
- **Time zones.** The team member's hours are kept as local times with a named zone; a booking is kept as an exact moment. Visitors see their own zone and its name, the team member sees theirs. Tests for the change to and from summer time, also between two zones.
- Free times are worked out on the server: hours, days off, breaks, earliest booking, most in one day, and the member's own Harvest events. The public page learns only free times, never why another time is missing.
- **Where.** In person: address and directions. Phone: the number is asked, the team member calls. Video: the member's own link (Zoom, Google Meet or another https link). The link is never in the page source; only people who booked get it. The settings remind the member once to turn on a waiting room, because every booking uses the same link.
- **Details.** Name and email, a number only for phone meetings, a note if they want. The person is saved in People or matched by the existing rules. Booking gives no permission for newsletters or messages. The note can be personal: only the member who is met, owners and admins see it, and it is not put into the subject of an email. Bookings are in the account download, account deletion and ministry closing.
- **Move or cancel** through a signed link of that booking; opening it changes nothing. It stops working after the meeting. When the team moves or cancels, the person is told by email and nothing is changed silently.
- **Abuse.** Same limits as public forms, at most a few open bookings per address, and an address that isn't confirmed can't fill the calendar: details in the security plan before building.
- **Emails** are service mails, sent only while real sending is on, never twice, and not for a cancelled meeting. While sending is off the page doesn't say that an email was sent; it shows "Add to your calendar" and a link to copy. The member always gets the notice in the app.
- "Meet with …" shows a team member only after that member said yes to it.
- A booking shows in the member's Harvest calendar. The block shows nothing to visitors when no meeting is on; `none` shows when there are no free times.
