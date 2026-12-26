// Book a meeting, the server. Names and shapes first (26 Dec 2026), so screens and emails can be built against them; each function is filled in next.
//
// Routes (all JSON; a wrong or old link, a member who is not shown, a meeting that is off and a closing ministry answer the same 404 "not available"):
//   GET  /@{handle}/booking                      -> { hosts: PublicHost[]; proof: string }
//   GET  /@{handle}/booking/slots?kind&from&days&timeZone -> PublicSlots
//   POST /@{handle}/booking/hold     HoldInput    -> HoldResult
//   POST /@{handle}/booking/confirm  confirmInput -> ConfirmResult      (the emailed code; no session needed, either address)
//   GET  /api/public/booking/{token}              -> ManageView         (opening changes nothing)
//   GET  /api/public/booking/{token}/slots?from&days&timeZone -> PublicSlots
//   POST /api/public/booking/{token}/move   moveInput -> { booking: VisitorBooking } | { outcome: "taken" }
//   POST /api/public/booking/{token}/cancel            -> { outcome: "cancelled" }
//   GET  /api/public/booking/{token}/calendar          -> text/calendar
//   GET  /api/public/booking/{token}/join              -> { site: string }     (POST the same: 303 to the video link)
//   GET  /api/workspaces/{t}/booking                    -> BookingOverview
//   PUT  /api/workspaces/{t}/booking/me     memberInput -> BookingOverview
//   POST /api/workspaces/{t}/booking/days-off daysOffInput -> DaysOff ; DELETE …/days-off/{id}
//   POST /api/workspaces/{t}/booking/kinds  kindInput   -> BookingKind ; PATCH and DELETE …/kinds/{id}
//   GET  /api/workspaces/{t}/booking/bookings?tab=      -> { items: TeamBooking[] }
//   GET  /api/workspaces/{t}/booking/bookings/{id}      -> TeamBookingDetail
//   POST …/bookings/{id}/move moveInput ; …/cancel ; …/host { userId }
//   GET  /api/workspaces/{t}/booking/bookings/{id}/slots?from&days&timeZone -> PublicSlots
export * from "./public";
export * from "./team";
export * from "./mail";
