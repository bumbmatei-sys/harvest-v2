# Book a meeting: choices made while building (26 December 2026)

The rules are `docs/design/reference/booking/README.md`. These were not said there and are open to change.

- A visitor who is not signed in types a code sent for that booking only: no account, no session, on whichever address the page is on. It is kept hashed,
  lives as long as the ten-minute hold, allows five tries and shares the per-address limits of sign-in codes. The address and number are kept sealed.
- One unconfirmed time per address: choosing another lets the first go.
- One member is never double booked, also across two ministries they serve.
- Past the limit of open bookings (three per address and ministry) the answer says so, only after the address is confirmed.
- The team may move a meeting at short notice and past the day's usual number; two meetings at once stay impossible.
- A person saved by booking is matched by email only; their source reads "Booked a meeting".
- Kept (decided): notes, addresses and numbers 30 days, bookings 12 months; `public.booking_cleanup` on the one clean-up schedule.
