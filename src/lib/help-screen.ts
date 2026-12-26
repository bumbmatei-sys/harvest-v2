/**
 * The screen a report was written from, for Harvest staff. The words come from this list only, never from the address: an address can hold the name of a
 * ministry, a community or a person.
 */
// Kept in small letters: a capitalised word here would read as a message namespace to the build.
const screens: Record<string, string> = {
  home: "home", account: "account", appearance: "appearance", bible: "bible", blog: "blog", calendar: "calendar", campaigns: "projects", "church-profile": "church profile",
  communities: "communities", connect: "connect", contacts: "contacts", content: "content", courses: "courses", creators: "creators", crm: "people", discover: "discover",
  docs: "docs", events: "events", files: "files", giving: "giving", "link-in-bio": "link in bio", livestream: "livestream", mail: "mail", ministers: "ministers",
  newsletter: "newsletter", pages: "pages", products: "products", "reading-plans": "reading plans", requests: "requests", services: "services", settings: "settings",
  site: "website", social: "social", store: "store", volunteers: "volunteers",
};
export function screenName(pathname: string) {
  const parts = pathname.split("/").filter(Boolean);
  const first = parts[0] === "workspaces" ? parts[2] : parts[0];
  const name = !first ? "home" : Object.hasOwn(screens, first) ? screens[first] : "another screen";
  return name.replace(/^./, (c) => c.toUpperCase());
}
