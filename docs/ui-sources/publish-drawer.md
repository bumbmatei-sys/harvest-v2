# Article Publish drawer

Drawing: `docs/design/reference/social/articles-light.html` and `articles-dark.html`, frame "Publish". No new kit item: the shared `ResponsivePanel`
(drawer on a phone, window on a computer), `Item` rows (list-block2 kit code already in the repo), `Switch`, the date field, `NativeSelect`,
`ConfirmDialog`, `NamesQuestion` and `PlatformLogo`.

It replaces the editor's Publish step. On a phone it opens from "Next" under the text (not from the "..." menu); on a computer from the header.
WordPress and Wix always have their row; where connecting is not offered it says "Coming soon". A copy set to "Same time" counts as changed when the
article's time moves. Additions to the drawing, so nothing the step could do is lost:

- A website that is switched on shows its timing (same time, draft, own time) and what it does not carry over.
- A copy already sent shows its state, "Open copy", and whether the change goes with **Save changes**; a disputed create shows "Check status".
- The writer's name choice, Unschedule, Unpublish (with its confirmation) and Open article.

A social post and a newsletter are made as drafts only, through the linked drafts that already exist; nothing is sent.
