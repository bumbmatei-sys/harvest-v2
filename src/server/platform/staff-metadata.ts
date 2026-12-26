import type { Metadata } from "next";
import { getDb } from "../../db/client";
import { optionalSession } from "../page-session";
import { staffRole } from "./staff";
import { roleAllows } from "../../lib/staff-roles";

/** The browser title of a staff page, only for someone the page would open for: with its switch off, or for anyone else, the address says nothing about itself. */
export async function staffMetadata(open: boolean, title: () => Promise<string>, needs: "staff" | "admin" = "staff"): Promise<Metadata> {
  const robots = { index: false, follow: false };
  if (!open) return { robots };
  const session = await optionalSession().catch(() => null);
  const role = session && (await staffRole(getDb(), session.user.id).catch(() => null));
  return role && (needs === "staff" || roleAllows(role, "publish")) ? { title: await title(), robots } : { robots };
}
