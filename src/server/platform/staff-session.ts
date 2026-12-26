import { sharedScope } from "../../lib/shared-scope";

/** The id of the verified session behind a staff request. `withUser` passes it to the database while one is set. */
export const staffSession = sharedScope<string>("staff-session");
