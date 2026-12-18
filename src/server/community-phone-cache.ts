import { cache } from "react";
import { communityPhone } from "./community-phone";

/** One bundle per request: the shell and the screen under it read the same member list and shelves. */
export const communityPhoneCached = cache(communityPhone);
