/**
 * The navigation reference's generic record row (`line()` with the small app tile): 24px tile, 14px title over a 12px line, chevron, a hairline between rows
 * and at least 48px to tap. Class strings only, for shadcn `Item` rows drawn by the unified phone's tool lists.
 */
export const recordList = "flex flex-col divide-y divide-[var(--hv-row-line)]";
export const recordRow = "min-h-14 w-full flex-nowrap gap-[11px] rounded-none border-0 px-0 py-2 text-start outline-none hover:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";
export const recordTile = "size-6 rounded-[7px] [&>svg]:size-[15px]";
export const recordTitle = "block w-full truncate text-sm leading-[1.4] font-medium tracking-[-0.15px]";
export const recordDetail = "line-clamp-1 text-xs leading-[1.4]";
/** shadcn `ItemMedia` pins itself to the top of a two-line item; the reference centres the tile. */
export const recordMedia = "!translate-y-0 !self-center";
export const recordChevron = "size-[15px] shrink-0 text-muted-foreground";
