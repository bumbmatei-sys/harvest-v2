# Harvest team area

Approved by the founder on 25 December 2026 ("Yes, I approve the log-in emails and Harvest team screens, build them"). Build it as drawn. Synthetic data only. The list "Problems and ideas" is drawn in `../help` (`dstaff`).

Open `team.html?s=<screen>`, with `&theme=dark` for dark.
Phone: `setup`, `lock`, `home`, `team`, `add`, `person`, `mins`, `min`, `hist`. Computer: `dhome`, `dteam`, `dmins`, `dlock`.

## Who
| Role | May |
|---|---|
| Owner | everything, and add, change or remove team members |
| Admin | review, hide and restore, publish What's new and Known issues, answer problems |
| Helper | answer problems, look at reviews; changes nothing else |

- Today's `reviewer` becomes Helper, `admin` stays. There is always at least one owner; the last one can't leave or be removed. The first owner is set only by the operations script, never from a screen.
- Every right is checked on the server and in the database. A role shown on a screen grants nothing.

## Getting in
- Normal sign-in, then a second check: a passkey (Face ID, fingerprint, security key) or a code from an authenticator app. Never a code by email.
- First time: set it up before anything else opens. At setup, ten recovery codes are shown once and stored only as keyed hashes. Each works once.
- The second check counts for 12 hours on that device and session; hiding, restoring and team changes need one from the last 15 minutes.
- An owner can reset a member's second check. Resetting an owner's needs the operations script.
- Without staff rights every address answers like an unknown page. Nothing in the app links to it for others.
- A team member uses an account of their own for this. The area works for any account; the setup screen advises nothing.

## What it never shows
- A ministry's people, gifts, messages, notes, answers or files, and no way to act as a ministry or a person. The functions behind the screens return only name, plan, since when, state of the public page, closing or not, contact address the ministry published, and counts of problems and reports.
- Numbers on Home are counts of ministries by plan, nothing about persons.

## Also
- Every action and every opened report is in History: who, what, when. Nobody can change or delete it; it follows the retention rules for staff audit.
- Invitations: by link to copy, 7 days, for one address, used once. No email until real sending is allowed.
- The existing review pages (Discover, communities, giving, reading plans, churches, directory) move into this frame, with the same rules as today.
- "Continue with Face ID" says what the device really offers; "Use a passkey" where that isn't known.
