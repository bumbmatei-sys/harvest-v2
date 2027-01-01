"use client";
import { authClient } from "@/lib/auth-client";

/** The signed-in person's own picture, for the avatars that stand for them (header and account menu); null until it is known, or when they have none. */
export function useMyPhoto() {
  return authClient.useSession().data?.user.image ?? null;
}

/**
 * After the person's picture was changed or removed: the session it is read from is asked for again, so every avatar on screen follows at once. A page
 * refresh alone does not reach it. Where no avatar is on screen nothing is fetched; the next one to appear reads it anew.
 */
export const refreshMyPhoto = () => authClient.$store.notify("$sessionSignal");
