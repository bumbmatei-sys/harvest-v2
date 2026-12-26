import { personalHomePath } from "./ministry-landing";

// Discover (and the staff review page, which asks for a fresh sign-in) are also safe return paths: fixed paths with a plain query string.
export const discoverReturn=/^\/(?:discover|platform\/(?:discover|totals))(?:\?[a-z0-9=&%_.+-]{0,200})?$/i;
// The Harvest team's invitation link and second check (with the next staff page, and the one-time setup token after a reset). Both pages only show.
export const staffReturn=/^\/platform\/(?:join\?invite=[A-Za-z0-9_-]{20,100}|check(?:\?(?:next=%2Fplatform(?:%2F[a-z-]+)*(?:&setup=[A-Za-z0-9_-]{20,100})?|setup=[A-Za-z0-9_-]{20,100}))?)$/;
export const communityReturn=/^(?:\/communities\/[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])(?:\?(?:invite=[a-f0-9]{64}|qr=(?:[a-f0-9]{32}|[0-9A-HJKMNP-TV-Z]{12})))?|\/campaign-invitations\/[A-Za-z0-9_-]{43})$/;
// A free course or download page (and a course's lessons) may also be a return path: the learner signs in and lands where they started.
// The account deletion screen asks for a fresh sign-in and returns there; a serving invitation mail opens the Serving page, which only shows.
export const accountReturn=/^\/account\/(?:delete|serving)$/;
// Handing a ministry over, or closing it, asks for a fresh sign-in and returns to that settings screen, which only shows.
export const ownershipReturn=/^\/workspaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/crm\/people\?settings=(?:members\/ownership|data\/close)$/;
// Keeping a closing ministry asks for a fresh sign-in and returns to its screen, which only shows.
export const closingReturn=/^\/workspaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/home$/;
// A ministry invitation returns to its fixed page; the token waits in this tab's session storage, never in the address.
export const invitationReturn=/^\/invitations\/accept$/;
// `?save=1` is a course's Save pressed by a visitor: the page saves it once they are back, and nothing else may follow the address.
export const catalogReturn=/^\/(?:courses\/[a-z0-9][a-z0-9-]{1,58}[a-z0-9](?:\/learn|\?save=1)?|products\/[a-z0-9][a-z0-9-]{1,58}[a-z0-9](?:\/learn)?)$/;

// A church profile link someone was sent: the page only shows; choosing or following stays the person's own press.
export const churchReturn=/^\/account\/churches\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A ministry's public page and one of its events: the person signs in to follow or to answer and lands back there. `?answer=` is the button tapped in an
// email; the page only makes it ready. Handle and slug as the app makes them, and nothing after them.
export const ministryReturn=/^\/@[a-z0-9][a-z0-9-]{1,28}[a-z0-9](?:\/ministry|\/events\/(?=[a-z0-9-]{1,80}(?:\?|$))[a-z0-9]+(?:-[a-z0-9]+)*(?:\?answer=(?:going|not-going))?)?$/;

// The Bible: the reader (optionally at one passage), saved verses, the plans and one plan. Exact shapes only.
export const bibleReturn=/^\/(?:bible(?:\?(?:v=[A-Z0-9]{2,12}&)?ref=[1-3]?[A-Z]{2,3}\.\d{1,3}(?:&verse=\d{1,3})?)?|bible\/plans(?:\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\/(?:start|overview))?)?|account\/bible\/saved)$/;

/**
 * A screen of the signed-in app a session ran out on (`back=`): a ministry's screens, the account's and a community's, on this site only. No segment can
 * start with a dot, so nothing climbs out. Kept apart from `next`: it only says where to go after signing in, never that somebody followed a public link.
 */
export const appScreenReturn=/^(?!\/account\/welcome(?:[/?]|$))\/(?:workspaces\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|account|communities\/[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9]))(?:\/[A-Za-z0-9][A-Za-z0-9_.-]{0,100}){0,8}(?:\?[A-Za-z0-9=&%_.+:,-]{0,300})?$/i;

/** A safe `next` path: an invitation, a community, Discover, a catalogue page, a church profile, account deletion or the Bible. Anything else is ignored. */
export function isSafeSignInReturn(next: string) {
  if (ministryReturn.test(next)) return true;
  return communityReturn.test(next) || discoverReturn.test(next) || catalogReturn.test(next) || accountReturn.test(next) || invitationReturn.test(next) || bibleReturn.test(next) || churchReturn.test(next) || ownershipReturn.test(next) || closingReturn.test(next) || staffReturn.test(next);
}

/**
 * Where sign-in sends a person who did not come from a claim (`connect=1` is handled by the page). A safe `next` path wins, then the app screen the
 * session ran out on. Old links from the free
 * app (`personal=1`) keep going to the free personal Home. Otherwise the landing rule decides at `/` (founder decisions, 17 Dec 2026).
 */
export function signInDestination(query: URLSearchParams) {
  const next = query.get("next");
  if (next && isSafeSignInReturn(next)) return next;
  const back = query.get("back");
  if (back && appScreenReturn.test(back)) return back;
  return query.get("personal") === "1" ? personalHomePath : "/";
}
