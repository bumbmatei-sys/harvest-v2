"use client";
import { useState } from "react";

/**
 * Whether a form that is a drawer on phones and a dialog or side sheet on desktop takes the phone layout. The choice is made when the form opens and held
 * until it closes: switching containers would mount the form again and lose the typed text (an iPad turned while typing crosses 1024px).
 */
export function useFormLayout(open: boolean, compact: boolean) {
  const [held, setHeld] = useState({ open, compact });
  if (held.open !== open) { setHeld({ open, compact }); return compact; }
  return open ? held.compact : compact;
}
