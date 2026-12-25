# Emails from Harvest itself

Approved by the founder on 25 December 2026 ("Yes, I approve the log-in emails and Harvest team screens, build them"). Build them as drawn. Synthetic data only.

`signin` (sign-in code), `newmail` (confirm a new address), `changed` (the address was changed), `invite` (invitation to a ministry's team); `phone` 390 wide, `desk` 640 wide, light and dark.

## Rules
- Drawn by the same renderer parts as the newsletter email (`../newsletter/email`): tables, inline styles, hosted pictures, dark mode, Outlook fallbacks.
- Each mail always has a plain text version with the same facts. If the designed part can't be made, the plain text is sent: a sign-in must never fail because of the design.
- The code is one piece of real text (no boxes, no spaces between digits), so it can be copied and phones can offer it. It is never in a picture, a link, a log or the subject.
- No tracking of any kind, no links in the code mails except the help address, no picture address that names the person.
- Length, lifetime, limits and routing of the codes do not change. The number of minutes comes from the policy, not from the text.
- All texts in the message files, in the person's language.
- The help address and the site address come from the settings, so they follow the move to the new domain.
- Invitations: the days come from the real rule. Real delivery stays off; "Copy link" stays until the founder says yes.
- `changed` goes to the old address, with the help address and without a sign-in link.
- Sign-in codes stay out of saved copies and logs at the mail provider, as far as its settings allow; what can't be switched off is written down in the setup notes.
