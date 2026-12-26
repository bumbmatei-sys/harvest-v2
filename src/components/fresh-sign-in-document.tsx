"use client";
import { useEffect } from "react";
import { hadPersonFlag } from "@/components/device-person";

/**
 * Reaching sign-in from a signed-in page (the session ended) loads the screen anew: the pages kept in memory go with the old document, so Back asks the
 * server again and shows nothing of them.
 */
export function FreshSignInDocument() {
  useEffect(() => { if ((window as unknown as Record<string, boolean>)[hadPersonFlag]) window.location.reload(); }, []);
  return null;
}
