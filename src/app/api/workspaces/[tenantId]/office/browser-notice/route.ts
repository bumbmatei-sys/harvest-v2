import { browserRoute, dismissBrowserNotice } from "@/server/office-browser";

/** Remembers that the person dismissed the Browser notice (per person and ministry, on the server). */
export const POST = browserRoute<{ tenantId: string }>(({ db, user, params }) => dismissBrowserNotice(db, user, params.tenantId), true);
