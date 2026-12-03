// Harvest Mobile M1: the phone menu (bottom tabs, section and page pills, create button) stays off in production until the founder turns it
// on (HARVEST_PHONE_MENU=enabled). Elsewhere it is a preview: on for a browser that carries the `harvest-phone-menu=on` cookie, so existing
// screens and browser tests keep today's phone layout. `disabled` forces it off anywhere.
export const phoneMenuCookie = "harvest-phone-menu";
export function phoneMenuEnabled(cookie: string | undefined, env: Record<string, string | undefined> = process.env) {
  if (env.HARVEST_PHONE_MENU === "disabled") return false;
  if (env.HARVEST_PHONE_MENU === "enabled") return true;
  return env.NODE_ENV !== "production" && cookie === "on";
}
