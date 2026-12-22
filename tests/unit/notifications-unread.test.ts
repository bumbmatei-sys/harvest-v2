import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { NotificationsScreen } from "../../src/components/account/notifications-screen";
import { markPersonalNoticesRead, unreadSlugs, unreadTotal } from "../../src/lib/mark-notices-read";

// Three old unread notices in one community, sixty newer read ones in another: only the newer ones are listed.
const unreadBySlug = { older: 3, newer: 0 };

describe("unread notices that are too old to be listed", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("are counted on the Notifications page", () => {
    const items = Array.from({ length: 60 }, (_, index) => ({ id: `n${index}`, kind: "like" as const, targetType: "post" as const, postId: null, actorUserId: null, actorName: "Synthetic Ruth", actorPhotoUrl: null,
      actorUnavailable: false, count: 1, detail: {}, read: true, createdAt: new Date(Date.UTC(2026, 0, 1)).toISOString(), slug: "newer", community: "Newer" }));
    const html = renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, timeZone: "UTC", children: h(NotificationsScreen, { initial: items, initialUnread: unreadBySlug }) }));
    expect(html).toContain("3 unread");
    expect(unreadTotal(unreadBySlug)).toBe(3);
  });
  it("are marked read by Mark all, in their own community only", async () => {
    const fetch = vi.fn(async (input: string) => new Response(input ? "{}" : null));
    vi.stubGlobal("fetch", fetch);
    const result = await markPersonalNoticesRead(unreadSlugs(unreadBySlug));
    expect(result).toEqual({ done: new Set(["older"]), failed: false });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/api/communities/older/notifications/read"]);
  });
});
