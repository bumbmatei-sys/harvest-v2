# Book a meeting

Approved by the founder on 25 December 2026 ("Yes, I approve the booking screens and emails"; "draw the booking screens now, build it after the merge"). **Build it after `ui-rework` is merged into `main`, first in line. Not before.** Synthetic data only.

Open `booking.html?s=<screen>`, with `&theme=dark` for dark.
- Visitors: `page` (the block), `day`, `who`, `call` (phone meetings also ask for a number), `done`, `vdone` (video), `change`, `none`, `dbook` (computer).
- No bookings yet: `empty` (phone), `dempty` (computer), approved on 26 December 2026 ("Yes that design is good"). Copy link when a meeting is on, New meeting when there is none.
- The team: `block`, `list`, `one`, `kinds`, `kind`, `vkind` (video), `times`, `dlist`, `dkind` (computer).
- Emails: `email-booked`, `email-soon` (day before), `email-video` (one hour before), `email-admin`; `phone` and `desk`, light and dark. The team member gets the same reminders.

## First version
Free meetings with one person of the team. Later: paid meetings, groups, sharing out across a team, a new video link per booking, busy times from connected Google or Outlook calendars.

## Rules
- **How long is the member's choice** (founder, 26 December 2026): every meeting has one length, 15, 30, 45 or 60 minutes. A visitor sees the length and can't change it, and a time is only offered when the whole meeting fits into the member's free hours.
- **Never two bookings for one time.** The database refuses overlapping bookings of one team member, breaks included; two people tapping at once: one gets the time, the other sees the free times again. A double tap makes one booking.
- **Time zones.** The team member's hours are kept as local times with a named zone; a booking is kept as an exact moment. Visitors see their own zone and its name, the team member sees theirs. Tests for the change to and from summer time, also between two zones.
- Free times are worked out on the server: hours, days off, breaks, earliest booking, most in one day, and the member's own Harvest events. The public page learns only free times, never why another time is missing.
- **Where.** In person: address and directions. Phone: the number is asked, the team member calls. Video: the member's own link (Zoom, Google Meet or another https link). The link is never in the page source; only people who booked get it. A tap on it first shows a page that names the site it leads to. The settings remind the member once to turn on a waiting room, because every booking uses the same link.
- **Details.** Name and email, a number only for phone meetings, a note if they want. The person is saved in People or matched by the existing rules. Booking gives no permission for newsletters or messages. The field says to keep it short, without private details. The note can still be personal: only the member who is met, owners and admins see it, and it is not put into the subject of an email. Bookings are in the account download, account deletion and ministry closing.
- **Move or cancel** through a signed link of that booking; opening it changes nothing, a button does. Moving gives a new link and the old one stops; it also stops after the meeting. The link is in no log and no referrer. When the team moves or cancels, the person is told by email and nothing is changed silently.
- **Confirmed address.** Someone who isn't signed in confirms the email address with a code, on the app's existing code screen, between `who` and `done`. Until then the time is held about 10 minutes, no person is created or matched in People, no reminder is planned and the video link isn't shown. Same limits as public forms, and at most a few open bookings per address.
- **Same answer.** A wrong or old link, a member who isn't shown, a meeting that is off and a closing ministry all say "not available". It never says whether an address has a booking. Busy, day off and full look the same from outside.
- **Emails** are service mails, sent only while real sending is on, never twice, and not for a cancelled meeting. While sending is off the page doesn't say that an email was sent; it shows "Add to your calendar" and a link to copy. The member always gets the notice in the app.
- "Meet with …" shows a team member only after that member said yes to it.
- A booking shows in the member's Harvest calendar. The block shows nothing to visitors when no meeting is on; `none` shows when there are no free times.
- **How long it is kept** (proposal, the founder decides before building): the note is erased 30 days after the meeting, the booking after 12 months.
- When the member leaves the ministry, open bookings go to an owner, who keeps, moves or cancels them; the person is told about a change.
- Off for real visitors until the collection gate says yes (`docs/decisions/hc-02-activation-gates.md`).
