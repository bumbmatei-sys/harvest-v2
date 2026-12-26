# Harvest team area

Founder decision, 25 December 2026: "What about an account only for harvest staff and owner (me)?", then "Yes, add the Harvest team area and draw the screens", then "Yes, I approve the log-in emails and Harvest team screens, build them". The approved screens let the owner add and remove team members.

This changes two earlier rules:

1. **Who grants staff rights.** 25 November (`founder-decisions-2026-11.md`): "granted only by an ops script (no self-serve, no UI)". Now an owner adds, changes and removes team members on a screen. Only the first owner, and resetting an owner's second check, still need the script.
2. **Passkeys.** ADR 0002 keeps sign-in by email code, without passkeys. That stays for signing in, for everyone. A passkey or an authenticator code is only the second check for Harvest staff.

Everything else about staff stays: every action audited, a sign-in from the last 15 minutes for anything about a person or a ministry, no access to a ministry's people, gifts, messages, notes, answers or files.

Rules and roles: `docs/design/reference/harvest-team/README.md`.
