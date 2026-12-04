// Harvest Mobile: the phone menu (top bar with avatar, section pills and search; floating page pills with the + button; bottom tabs) is the
// phone layout everywhere by default (founder approval, 4 Dec 2026). HARVEST_PHONE_MENU=disabled is the emergency off switch: it brings back
// the earlier phone layout (breadcrumb top bar and sidebar toggle). Desktop (from 1024px) is the same either way.
export function phoneMenuEnabled(env: Record<string, string | undefined> = process.env) {
  return env.HARVEST_PHONE_MENU !== "disabled";
}
