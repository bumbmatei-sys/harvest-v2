# Page builder redesign ("Your page")

Brief from the founder, 23 December 2026, relayed by the orchestrator. Builder: Builder 10. Branch `claude/page-builder`, on top of the U05 follow-ups;
the rest of U05 PR 2 (Articles block, person page) builds on it, so both use the new editor from the start.

Only shared parts already approved: `EditorShell`, `PhoneSheetContent`, Settings' grouped cards, colour tiles, chips, round header buttons, the phone
preview, shadcn primitives in `src/components/ui`. A new kit item needs its name and a preview link sent first. No migration, no outside service.

## Today

A "Step 1 of 5" box, the old field style (dashed squares, "Select cover"), a row of four buttons and the bottom bar over it all.

## Phone

- Full screen without the bottom bar. Header band: round Back, title "Your page", joined Preview and ••• buttons; Draft or Saved small under the title.
  ••• holds Messages, Page address, Share, Open page, Unpublish.
- No steps. One screen, top to bottom:
  1. The page's own header as it will look: tap cover, photo, name or description to change it in a drawer.
  2. **Content:** blocks as rows with a colour tile, name, one line of what is inside and a drag handle. Tap edits in a drawer; hidden ones are dimmed;
     ••• has Hide, Move up, Move down and Remove with Undo (Duplicate only if it exists today, it does not).
  3. **Add block:** an 80% drawer with search and coloured tiles in groups.
  4. **Design:** theme swatches; one page or tabs.
  5. **From your ministry profile:** the facts, with "Use another" and "Use ministry profile".
- One blue button, Publish or Publish changes, docked at the bottom. A problem shows on its own row; Publish with a problem opens that row.

## Desktop

The same list in a side panel (about 400px) on the left, the live page in a phone frame with a Phone/Desktop switch on the right; clicking a part in the
preview opens it on the left. Top right: saved state, Preview, •••, Publish. No outer card. Uses the new sidebar once #848 is in.

## Images (one component everywhere)

The cover is the upload area: empty, the whole area is one button with an icon and "Add cover"; filled, the picture with a small round camera button
inside, bottom right. The profile photo is the circle itself with a camera badge on its edge. No separate buttons, dashed squares or "Show a cover"
switch. A tap opens a drawer: Upload a picture, Choose from Files, Adjust, Remove (with Undo). Upload progress shows inside the image; a failure says so
there with Try again. File types and size appear only when a file is wrong. A desktop also takes a dropped file. The same component serves
Settings > Church profile (cover and logo) and pictures in blocks.

**Adjust:** after choosing, move and zoom inside the real cover shape or circle; the cropped file is made on the device before upload.

## Behaviour

- **First open** is never empty: name, photo, service times and address from the ministry profile are already there; suggested sections are faint rows
  with "Add" on each. Nothing goes public by itself.
- **Links:** paste an address and the block picks its icon and name from the address itself (Instagram, YouTube, WhatsApp, PDF and so on) on the
  device; nothing is fetched. A missing `https://` is filled in; a wrong address is explained at the field.
- **Always safe:** autosave with a quiet "Saved"; Undo after remove, hide and move; a new block scrolls into view and is briefly highlighted.
- **Publish:** a short drawer, "What visitors will see": the page address with Copy, only the problems that block it (tap goes there), Publish. Then
  "Your page is live" with Share, Copy link, the QR code (the one we have) and Open page.
- **Preview:** exactly the visitor's page, light and dark; the scroll position is kept on the way back.
- Text edited in a drawer updates the page behind it while typing.

## Keep

Every block and function of today, permissions, autosave, the effective-name check, the unpublish text, the old editor for
`HARVEST_LINK_IN_BIO=disabled`, and the public page's data. One editor for every ministry type and later the person's page.

## Check

320, 390, 1280 and 1440, light and dark, keyboard open, reordering without dragging, 44px targets, axe, reduced motion.

## Order

First pictures early (a spec run with `HARVEST_E2E_SHOTS=1`): empty and filled cover and photo, the image drawer, Adjust, the block list, Add block, a
block drawer, the Publish drawer, desktop. The commit goes to the orchestrator before the rest is finished.
