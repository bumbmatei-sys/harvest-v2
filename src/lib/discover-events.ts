/** One listed public event, as Discover may show it: what the public page already shows, nothing about people. */
export type DiscoverEvent = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string; online: boolean; place: string | null; host: string; handle: string; slug: string };
export const eventWindows = ["upcoming", "week", "month"] as const;
export type EventWindow = (typeof eventWindows)[number];
