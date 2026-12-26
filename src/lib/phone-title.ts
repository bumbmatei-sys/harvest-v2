/**
 * What the phone header's title opens (founder, 26 Dec 2026). Home opens its account or ministry switcher; a screen that publishes its own picker
 * (Mail's folders) opens that; an app with two or more pages this person can open lists those pages. Anything else is null: the title is plain text,
 * with no arrow and nothing to press. Switching ministry or going to the personal app stays behind the profile picture.
 */
export function phoneTitleMenu({ home, homeOpens, published = false, pages }: {
  home: boolean; /** What Home's title opens; null when there is nothing to switch (signed out). */ homeOpens: "switcher" | "account" | null; published?: boolean; /** The open app's pages this person can open. */ pages: number;
}): "switcher" | "account" | "action" | "pages" | null {
  if (home) return homeOpens;
  if (published) return "action";
  return pages > 1 ? "pages" : null;
}
