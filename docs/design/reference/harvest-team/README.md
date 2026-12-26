# Harvest team area

Approved by the founder on 25 December 2026 ("Yes, I approve the log-in emails and Harvest team screens, build them"). Build it as drawn. Synthetic data only. The list "Problems and ideas" is drawn in `../help` (`dstaff`).

Open `team.html?s=<screen>`, with `&theme=dark` for dark.
Phone: `setup`, `lock`, `home`, `team`, `add`, `person`, `mins`, `min`, `hist`. Computer: `dhome`, `dteam`, `dmins`, `dlock`.

Added on 26 December 2026: `pause`, `pausew`, `paused`, `acc` (approved: "I approve go"), and no small "Harvest team" line above the title on the computer; the title stands at the top.

## Who
| Role | May |
|---|---|
| Owner | everything, and add, change or remove team members |
| Admin | review, hide and restore, publish What's new and Known issues, answer problems |
| Helper | answer problems, look at reviews; changes nothing else |

- Today's `reviewer` becomes Helper and `admin` stays. On purpose, a Helper no longer approves or rejects listings or closes reports, as a reviewer does today; that is for Admins and the Owner. Verifying churches stays with Admins and the Owner. There is always at least one owner; the last one can't leave or be removed. The first owner is set only by the operations script, never from a screen.
- Every right is checked on the server and in the database. A role shown on a screen grants nothing.

## Getting in
- Normal sign-in, then a second check: a passkey (Face ID, fingerprint, security key) or a code from an authenticator app. Never a code by email.
- First time: set it up before anything else opens. At setup, ten recovery codes are shown once and stored only as keyed hashes. Each works once.
- The second check counts for 12 hours on that device and session, for the lists only. Opening a report, a picture or a ministry, and every change, need one from the last 15 minutes. That keeps today's 15-minute rule for everything about a person or a ministry.
- The second check is bound to the session in the database, so the functions behind the screens can check it too, not only the web layer. Wrong codes are limited; an authenticator code works once.
- An owner can reset a member's second check, never their own. Resetting an owner's needs the operations script.
- Without staff rights every address answers like an unknown page. Nothing in the app links to it for others.
- A team member uses an account of their own for this. The area works for any account; the setup screen advises nothing.

## What it never shows
- A ministry's people, gifts, messages, notes, answers or files, and no way to act as a ministry or a person. The functions behind the screens return only name, plan, since when, state of the public page, closing or not, contact address the ministry published, and counts of problems and reports.
- Numbers on Home are counts of ministries by plan, nothing about persons.

## Also
- Every action and every opened report is in History: who, what, when. Nobody can change or delete it; it is kept 12 months, today's rule for staff audit.
- Invitations: by link to copy, 7 days, only for that verified address, used once. A new member can do nothing before the second check is set up. No email until real sending is allowed.
- The existing review pages (Discover, communities, giving, reading plans, churches, directory) move into this frame, with the rules above.
- "Continue with Face ID" says what the device really offers; "Use a passkey" where that isn't known.
- Nobody changes their own role. Removing someone, changing a role and resetting a second check end that person's open staff sessions at once. Invitations, role changes, removals and resets tell all owners in the app.
- "At least one owner" is held under a lock, so two owners can't remove each other at the same moment. An owner who is the last one can't delete their account before naming another.
- Searching ministries is logged and limited; there is no export.
- The decision behind this is `docs/decisions/2026-12-25-harvest-team-area.md`.

## Pausing a ministry or an account
- For the Owner and Admins, with a second check from the last 15 minutes and a reason; everything is in History. Nobody pauses themselves or an Owner; only an Owner pauses another member of the team.
- A ministry is paused on its page in the Ministries list. Everything public closes, and nothing is sent. Its team can sign in, read and export, but not change or publish; a line on top says that it is paused and where to write. People keep the courses and downloads they have; gift records and receipts stay.
- An account is found only by its exact email address; there is no list. All its sessions end. Only after a correct code the person reads "Your account is paused. Write to hello@theharvest.io and a person looks at it." A ministry they own is named, and not paused along with the account.
- "End the pause" puts back what was there. Posts and emails whose time has passed go back to drafts and are not sent late.
- On a computer the question is a centred window and the ministry opens as on the phone, in the frame of `dmins`.
