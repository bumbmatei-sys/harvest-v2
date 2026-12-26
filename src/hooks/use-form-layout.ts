"use client";
import { useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";

/**
 * The layout a form opened in, kept until it closes. A form that is a drawer below 1024px and a dialog above it must not switch while it is open
 * (a tablet turned over): the fields would be built again and what was typed would be gone. `open` is the form's open state, `compact` the layout now.
 * It is taken at the first open render after hydration: before that `compact` is the server's guess, and a form opened from the address
 * (`?create=`) while the page starts would keep the desktop dialog on a phone.
 */
export function useFormLayout(open: boolean, compact: boolean) {
  const hydrated = useHydrated(), [held, setHeld] = useState<boolean | null>(null);
  if (!open && held !== null) setHeld(null);
  if (open && held === null && hydrated) setHeld(compact);
  return open ? held ?? compact : compact;
}
