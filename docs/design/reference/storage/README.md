# Storage (files, Google Drive, OneDrive)

Look approved by the founder on 24 Dec 2026, with the plain Harvest wheat (`HarvestLogo`, no tile) beside Harvest in the sidebar and in the phone's pills. PRD: `docs/prd/PRD-v2.7-companion.md` section 11. Extends the Storage screen of `docs/acceptance/files-screen.md` (kit `file-manager`), same route and permissions.

Screens: all files, storage used, add, connect a drive, Google Drive, an open file. All numbers in the drawings are examples.

Build rules
- Storage used: the same total the plan limit uses (`storageBytes`, all owned files), counted on the server, never from the latest 100 files. By kind, by part of the app, month-end history from now on (no invented past months), biggest files. "Full in about N months" only with at least three months of history and growth.
- Chart colors, light and dark: videos #ea580c, photos #2563eb, audio #9b5de5, documents #0d9b6c, other gray. Name and size always beside the color.
- Google Drive: Harvest sees only files the person chooses (`drive.file`); never claim more. OneDrive: folders the person can open.
- Drives belong to one person; nobody else sees them until a file is shared with the ministry.
- Files left in a drive don't count toward Harvest storage. No provider storage numbers.
- New: folders, starred, recently deleted (30 days, still counted until gone), "Used in", link to a person.
- A deleted file that is still used somewhere: say where first.
- Off until approved: real connections (`OFFICE_*` switches stay false), and saving or copying out of a drive until the provider confirms it. Such actions are hidden, not gray.
- Files and drives respect roles: viewers cannot add or delete.
