/** Derived from Shadcn UI Kit item dashboard-modal19 (premium), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M4 row 28). Visual reference only; local changes: docs/ui-sources.md. */
/**
 * Create dialogs on a phone (Harvest Mobile M4; prototype "New contact" and kit dashboard-modal19, approved 3 Dec 2026): the dialog fills the screen
 * like a native create page, with stacked fields. Put this on DialogContent together with `data-phone-form`, which globals.css uses to draw every
 * field and button inside at 44px below lg. Desktop keeps the centred dialog.
 */
export const phoneFormDialog = "max-lg:inset-0 max-lg:top-0 max-lg:left-0 max-lg:h-dvh max-lg:max-h-dvh max-lg:max-w-none max-lg:translate-x-0 max-lg:translate-y-0 max-lg:content-start max-lg:rounded-none max-lg:border-0 max-lg:pt-[calc(1.5rem+env(safe-area-inset-top))] max-lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-lg:data-[state=open]:zoom-in-100 max-lg:data-[state=closed]:zoom-out-100";
/** A 16px radio or checkbox inside a 44px label row: below lg an invisible extension around it makes its own tap area 44px as well. */
export const phoneRadioTap = "relative max-lg:after:absolute max-lg:after:-inset-3.5 max-lg:after:content-['']";
