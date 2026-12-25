# The newsletter editor and its blocks

Drawn on 25 December 2026 after the founder's request: "Make sure to design the blocks so I can replicate all these and do them as I want." **Approved by the founder on 25 December 2026** ("Yes these are amazing. Make the newsletter as in depth as you know."); more blocks are being drawn at the same request. Synthetic data only.

- The nine newsletters in `../email` are made only of these blocks. A person can start from a blank newsletter and rebuild each of them; a test does exactly that.
- `canvas`: tap a block to choose it. The bar moves it up or down, copies it, deletes it (with Undo) or opens its options. "+" between two blocks adds one there. Text can also be typed in the email itself.
- `add-block`: 16 blocks shown as small real previews, drawn by the renderer of the email. Search finds them by name. The header and the footer are always there; the footer's address and Unsubscribe can't be removed.
- `block-options`: every part can be changed or left out: layout, picture, small line, title, text, button. An empty field leaves no gap. "Change" opens the ready pictures, the ministry's files and upload.
- `list`, `row`: rows are dragged, added and removed. In front of a row stands a date, an icon with its color, a picture or nothing, mixed freely in one list. "Add from my events" fills date, time and place; Articles have the same for the ministry's articles.
- `design`: color, letters, corners and background for the whole newsletter; "Use this for every new newsletter" keeps it as the ministry's own. Text on the color keeps a contrast of at least 4.5:1.
- `computer`: options on the left, the email on the right. The computer and phone view buttons stand in the header beside undo and redo (founder, 25 December), so the preview starts at the top, level with the panel. With no block chosen the panel shows who gets it, subject, when, Add a block, Design and Templates, as today.
- Phone: drawers, blue "Done". Tap targets 44px.

## Sixteen more blocks (`more-blocks-1`, `more-blocks-2`)

Drawn on 25 December 2026 after "more if you have more ideas". **Approved by the founder on 25 December 2026** ("Yes I like them"). Built after the first sixteen, as their own pull request.

- **From the app:** Are you coming?, Save the date, Watch live, Course, PDF or ebook, Community, Bible readings, Serve and Place are picked from what the ministry already has, with "New ..." as the first row of the picker. Only published things that the reader can open. Nothing private: no member names, no number of people coming, no private address, no meeting link.
- **Written by hand:** Side by side, Before and after, In numbers, Steps, Notice, Team, Question.
- An email can't be changed after sending. Places left, counts that move and countdowns are not shown. Dates are always written out.
- Are you coming? and Question: a tap opens Harvest with that answer chosen, and the person confirms there. Opening a link alone never answers, because mail programs open links by themselves. Question belongs to a form of the ministry and follows its rules; both stay behind the switches of real collection.
- Place shows a picture of the map made by the app, with the "© OpenStreetMap" credit. Without the map there is a card with the address only. Directions opens the reader's own map app.
- Team names only people who agreed to be shown. Pictures with people keep the question "Did everyone named or shown agree?" before sending.
- PDF or ebook opens in Harvest and is never attached to the email. Bible text is King James Version.
