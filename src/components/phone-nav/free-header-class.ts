/**
 * The frame header classes of the free app's phone header (`FreePhoneHeader`). With the unified menu (the default): the rule, the header colour and the padding of the
 * founder's People reference. With HARVEST_UNIFIED_NAV=disabled: the earlier ruleless header.
 */
export const freePhoneHeaderClass = (unified = true) => unified
  ? "phone-header-curve max-lg:sticky max-lg:top-[env(safe-area-inset-top)] max-lg:z-20 max-lg:before:absolute max-lg:before:inset-x-0 max-lg:before:bottom-full max-lg:before:h-[env(safe-area-inset-top)] max-lg:before:bg-[var(--hv-header)] max-lg:[&>div]:gap-0 max-lg:[&>div]:px-[17px] max-lg:[&>div]:pt-[13px] max-lg:[&>div]:pb-0"
  : "max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3";
