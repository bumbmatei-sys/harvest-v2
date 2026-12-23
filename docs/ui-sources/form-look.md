# Form look for drawers and dialogs (founder, 23 Dec 2026)

No new kit item: one unlayered CSS rule in `globals.css` on `data-form-look` (set by `ui/sheet`'s bottom and right panels and `ui/dialog`), so existing fields, radios and buttons keep their markup and behaviour. Fields are filled with no line (48px on phones), choices are rows with a check in one card, buttons are rounded and the main one spans a phone. `quickFormClass` no longer styles fields itself. Outside drawers and dialogs nothing changes.
