"use client";
import { authClient } from "@/lib/auth-client";

/** The signed-in person's own picture, for the avatars that stand for them (header and account menu); null until it is known, or when they have none. */
export function useMyPhoto() {
  return authClient.useSession().data?.user.image ?? null;
}
