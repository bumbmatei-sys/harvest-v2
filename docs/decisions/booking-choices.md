# Book a meeting: choices made while building (26 December 2026)

The rules are `docs/design/reference/booking/README.md`. These were not said there and are open to change.

- A visitor who is not signed in types a code sent for that booking only: no account, no session, on whichever address the page is on. It is kept hashed,
  lives as long as the ten-minute hold, allows five tries and shares the per-address limits of sign-in codes. The address and number are kept sealed.
- Choosing another time lets the page's own held time go, by its signed token only, never by an address. With the same address the hold, its code and its ten
  minutes are kept and moved. The meeting itself must fit into the free hours; a break is
  only the space between meetings and busy events.
- Deleting an account cancels its coming meetings, so the member met is told.
- One member is never double booked, also across two ministries they serve.
- Past the limit of open bookings (three per address and ministry) the answer says so, only after the address is confirmed.
- The team may move a meeting at short notice and past the day's usual number; two meetings at once stay impossible.
- A person saved by booking is matched by email only; their source reads "Booked a meeting".
- Kept (decided): the note 30 days; the booking, with name, address and number, 12 months; a hold never confirmed until the next clean-up, within a day; `public.booking_cleanup` on the one clean-up schedule.
- A visitor's confirmed address is kept in the booking, sealed. It is in the ministry's meetings file (without the note), in "Download my data" of an
  account with that confirmed address, and goes when that account is deleted. A replay of deletions after a restore does not yet remove these.
- Erasing a person in People empties their bookings (name, address, number, note) and cancels coming ones; merging moves them to the kept person.
- A member leaving or deleting the account tells the visitor nothing until an owner gives the meeting to someone; then they are told who, with a new link.
