# UI rework R4: Tools A (Courses, Files) and the confirmation audit

Audit at 390 px on a seeded demo ministry (courses, a file, forms, events, docs, campaigns). Forms, Events, Docs and Newsletter campaigns already follow the pattern (search pill, ••• and chips from real data) and were left alone.

## Fixed
- Courses: with data, the ••• was a stray button under the search; it now sits in the header's actions place beside the search, with the add.
- Files: the "Only ready files can be downloaded." line is not drawn on the unified phone (the Status column says it); the 25-file cap note stays.

## Shell check (Store, Website, Reports, Social composer; no redesign)
Each opens inside the unified phone shell: the shared header with the title, bell and avatar, the dock, no breadcrumb, no sideways scroll and no 44px target failures. Reports keeps two lines of metadata (the period and "Counts below 5 are hidden to protect people"); the second is a privacy constraint and stays. Dock clearance is the shell's own padding, shared by every screen; I did not measure it per page at the end of long pages.

## Evidence
e2e `r4-courses-files` (data; header order, ••• on the search row, 44px, no helper line); `courses-products-screens` and `m22-store-start-phone` pass; `files.spec` fails only locally because it hard-codes port 3100.
