# Book a meeting: choices made while building (26 December 2026)

The rules are `docs/design/reference/booking/README.md`. These were not said there and are open to change.

- A visitor who is not signed in confirms the address with the app's own email sign-in code, so confirming also signs them in. No second code system.
- The confirming happens on the app address; the website address serves the free times and the holding only.
- One member is never double booked, also across two ministries they serve.
- Past the limit of open bookings per address the answer is "taken", as for any other time: nothing is said about the address.
- The team may move a meeting at short notice and past the day's usual number; two meetings at once stay impossible.
- A person saved by booking is matched by email only; their source still reads as added by hand until a "booking" source is designed.
- How long things are kept is two constants in `src/lib/booking.ts`: notes and phone numbers 30 days, bookings 12 months.
