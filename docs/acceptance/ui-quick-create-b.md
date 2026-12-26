# Quick create B: Invite someone, Note, QR code

Layout source: `docs/design/reference/navigation/missing-screens-reference.html` (`form()`). Stacked on Quick create A (#663), which adds the host.

## Delivered
- **Invite someone** (members:write): the existing invitation service (`POST .../invitations`: email, role Member, Viewer or Admin). The invitation is recorded and never delivered (`INVITATION_DELIVERY_LIVE` is off), so after saving the sheet says "No email was sent" and shows the invitation link with a copy button. The reference's "personal message" field is not drawn: the service has no such field.
- **Note** (docs:write, and notes:write for a linked person): on its own it is a new Doc with the title and the text as paragraphs (create, then its first page); "Link to" a person saves it as a CRM note on that person's record (the title as its first line).
- **QR code**: a standalone code for a public HTTPS link (`qrDestination`: https only, a real host, no sign-in details, at most 200 characters), made in the browser, kept in memory and downloaded as PNG or SVG. No route, no storage, no redirect: the code points straight at the address. Campaign QR codes stay in Connect.
- New Create rows Invite someone and QR code (the Note row now opens the sheet).

## Evidence
e2e `r5-quick-create-b` (390 px, axe light and dark, 44px, invitation recorded and the link shown, a Doc with its text, a CRM note on the person read back from the database, an invalid link refused, the PNG downloaded); unit `quick-qr`.

## Not delivered
New message (the next PR). No migration.
