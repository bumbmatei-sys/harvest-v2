/**
 * What the bells read recently, shared by the phone and desktop bells of one ministry (keyed by address). It belongs to the signed-in person, so
 * sign-out empties it: the next person on the same device never sees the previous list, even if the sign-in screen does not reload the page.
 */
export const noticeReads = new Map<string, unknown>();
export const noticeFeeds = new Map<string, unknown>();
export function forgetNotices() { noticeReads.clear(); noticeFeeds.clear(); }
