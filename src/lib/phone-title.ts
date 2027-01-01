/**
 * What the phone header's title opens (founder, 26 Dec 2026). No title switches account: that is behind the profile picture. The personal Home's title is the
 * person's own picture, so it opens their account sheet; the ministry Home's is plain. A screen that publishes its own picker
 * (Mail's folders) opens that; an app with two or more pages this person can open lists those pages. Anything else is null: the title is plain text,
 * with no arrow and nothing to press. Switching ministry or going to the personal app stays behind the profile picture.
 */
export function phoneTitleMenu({ home, homeOpens, published = false, pages }: {
  home: boolean; /** What Home's title opens; null on the ministry Home and signed out. */ homeOpens: "account" | null; published?: boolean; /** The open app's pages this person can open. */ pages: number;
}): "account" | "action" | "pages" | null {
  if (home) return homeOpens;
  if (published) return "action";
  return pages > 1 ? "pages" : null;
}
