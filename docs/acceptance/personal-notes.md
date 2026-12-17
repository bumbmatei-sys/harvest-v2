# Personal notes

Use two synthetic accounts and a published lesson with a private lesson note.
Create a folder and a pinned plain-text draft through POST /api/account/notes.
Save twice with the same version. Only the first save succeeds. Search for
text shared by the draft and lesson and verify one result of each kind.
Move the draft by deleting its folder with moveTo and check the new version.
The other account must neither read nor change it, even with its ID.

Download the owner's data and check personalNotes, noteFolders and courseNotes.
Delete the account and verify the private rows are gone. Membership changes
preserve account-owned writing. A source UUID confers no rights to its target.
Mark a ready linked download as a social upload and verify it disappears
from content and fails to open.

Migration 0245 follows 0243 while 0244 is reserved. For recovery revert route
consumers first, preserve private rows and correct the database forward.
