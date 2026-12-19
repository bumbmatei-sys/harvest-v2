import { bioLink } from "../lib/site-address";
/** The address a visitor shares: the canonical public link of the page. */
export const shareBioLink = (handle: string) => bioLink(handle);
