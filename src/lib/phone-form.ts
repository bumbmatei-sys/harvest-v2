/** Derived from Shadcn UI Kit item dashboard-modal19 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M4 row 28). Visual reference only; local changes: docs/ui-sources.md. */
/**
 * Create dialogs on a phone (Harvest Mobile M4; prototype "New contact" and kit dashboard-modal19, approved 3 Dec 2026): the dialog fills the screen
 * like a native create page, with stacked fields. Put this on DialogContent together with `data-phone-form`, which globals.css uses to draw every
 * field and button inside at 44px below lg. Desktop keeps the centred dialog.
 */
export const phoneFormDialog = "max-lg:inset-0 max-lg:top-0 max-lg:left-0 max-lg:h-dvh max-lg:max-h-dvh max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:content-start max-lg:rounded-none max-lg:border-0 max-lg:pt-[calc(1.5rem+env(safe-area-inset-top))] max-lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-lg:data-[state=open]:zoom-in-100 max-lg:data-[state=closed]:zoom-out-100";
/** A 16px radio or checkbox inside a 44px label row: below lg an invisible extension around it makes its own tap area 44px as well. */
export const phoneRadioTap = "relative max-lg:after:absolute max-lg:after:-inset-3.5 max-lg:after:content-['']";
/**
 * A short create window on a phone (founder, 23 Dec 2026): a drawer at the bottom edge, as tall as its fields, in place of a white full page. Put it on DialogContent
 * together with `data-phone-form`. Desktop keeps the centred dialog.
 */
export const phoneDrawerDialog = "max-lg:top-auto max-lg:bottom-0 max-lg:left-0 max-lg:w-full max-lg:max-w-none max-lg:max-h-[90dvh] max-lg:translate-x-0 max-lg:translate-y-0 max-lg:content-start max-lg:overflow-y-auto max-lg:rounded-t-[25px] max-lg:rounded-b-none max-lg:border-x-0 max-lg:border-b-0 max-lg:pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-lg:data-[state=open]:zoom-in-100 max-lg:data-[state=closed]:zoom-out-100 max-lg:data-[state=open]:slide-in-from-bottom max-lg:data-[state=closed]:slide-out-to-bottom max-lg:[&>[data-slot=dialog-close]]:top-2.5!";
/** The title of a window in the form look: centred, clear of the X. On DialogHeader. */
export const centredTitle = "px-11 text-center sm:text-center";
