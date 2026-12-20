/** Harvest-owned layout, no kit code: it only orders existing kit-derived parts (the tables12 search InputGroup, the product-list5 ChipRow and the button-group15 PhoneRoundButton). Notes in docs/ui-sources.md. */
import { cn } from "@/lib/utils";

/**
 * The places of the phone list header (founder rule, 5 Dec 2026), top to bottom: `lead` (the search box, or a screen's own picker when it has no
 * search) with `actions` (the round add and More buttons) on the same row to its right; `chips` (the filter pills) with an optional `chips-end`
 * (the round filter button) on that row; `count` is its own place; with the unified menu the order is `title` + `actions`, then `lead` + `chips-end`, then `chips`; `filters` (removable filter chips); then `count` (the count line, "40 people"). Everything else in the
 * header keeps its order after the count.
 */
export type PhoneListSlot = "title" | "lead" | "actions" | "chips" | "chips-end" | "filters" | "count";

/** Marks an existing element as one place of the phone list header. Spread it on the element: `<form {...phoneListSlot("lead")}>`. */
export function phoneListSlot(slot: PhoneListSlot) {
  return { "data-phone-slot": slot } as const;
}

/** Marks a wrapper between the header and its places: on the phone list it adds no box of its own (`display: contents`); desktop keeps it. */
export const phoneListFlat = { "data-phone-flat": "" } as const;

/**
 * The shared phone list header. Below lg on a section list page (the `phone-list` variant), its marked places are laid out as one grid in the
 * founder's order, whatever component renders them (a server page renders the count and add button, a client toolbar the search and chips), so
 * every piece is rendered once (one create dialog, one filter panel). Desktop and the phone menu's off switch keep the children's own layout. The
 * rules live in `globals.css` (phone list header block).
 */
export function PhoneListHead({ className, children, ...props }: React.ComponentProps<"div">) {
  // The empty `title` place is where the unified menu draws the screen's title with its page dropdown (`PhoneTitleSlot` draws it here), so the title shares a row with the round buttons.
  // `data-phone-picker-slot` is where the shell draws the app's page picker (People | Organizations | ...) on a list screen: under the search row, on the header, as in the
  // founder's navigation reference. It is empty (and takes no space) until the shell puts the picker in it.
  return <div data-phone-list-head="" className={cn(className)} {...props}>{children}<div data-phone-picker-slot="" data-phone-slot="picker" className="empty:hidden lg:hidden" /></div>;
}
