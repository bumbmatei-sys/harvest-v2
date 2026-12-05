// A ministry invitation link carries its token in the URL fragment (`/invitations/accept#token=...`), so the token never reaches the
// server, a log or a Referer on GET. A signed-out visitor is sent through sign-in, which cannot carry a fragment back; the page keeps
// the token in this tab's session storage for that round trip only and removes it as soon as it is read again.
const tokenShape = /^[A-Za-z0-9_-]{43}$/;
export const invitationTokenKey = "harvest.ministry-invitation";

/** The token from a location hash, or null when it is missing or cannot be a token. */
export function invitationTokenFromHash(hash: string): string | null {
  if (typeof hash !== "string" || hash.length > 200) return null;
  const token = new URLSearchParams(hash.replace(/^#/, "")).get("token");
  return token && tokenShape.test(token) ? token : null;
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

/** Keeps the token for the sign-in round trip. False when the browser refuses storage (the person opens the link again after signing in). */
export function holdInvitationToken(storage: Storage | undefined, token: string) {
  try { storage?.setItem(invitationTokenKey, token); return Boolean(storage); } catch { return false; }
}

/** Reads and removes a held token, so it is used at most once and never outlives the visit. */
export function takeInvitationToken(storage: Storage | undefined): string | null {
  try {
    const value = storage?.getItem(invitationTokenKey) ?? null;
    storage?.removeItem(invitationTokenKey);
    return value && tokenShape.test(value) ? value : null;
  } catch { return null; }
}
