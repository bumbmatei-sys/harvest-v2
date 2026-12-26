import "server-only";
import { getTranslations } from "next-intl/server";
import { getDb } from "../../db/client";
import { staffRole } from "./staff";

/** The account menu's way into the staff pages, for a person with a staff role; null for everyone else, and whenever the role cannot be read. */
export async function staffEntry(userId: string) {
  if (!await staffRole(getDb(), userId).catch(() => null)) return null;
  return { href: "/platform", label: (await getTranslations("StaffEntry"))("team") };
}
