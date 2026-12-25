"use client";
import { useEffect } from "react";
import { checkOfflineAccess } from "@/lib/offline-access";

/** Runs the saved-files access check when the app opens and each time the internet comes back. */
export function OfflineAccessCheck() {
  useEffect(() => {
    const check = () => { void checkOfflineAccess().catch(() => {}); };
    check();
    window.addEventListener("online", check);
    return () => window.removeEventListener("online", check);
  }, []);
  return null;
}
