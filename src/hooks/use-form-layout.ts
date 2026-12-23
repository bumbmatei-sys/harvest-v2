"use client";
import { useState } from "react";

/**
 * The layout a form opened in, kept until it closes. A form that is a drawer below 1024px and a dialog above it must not switch while it is open
 * (a tablet turned over): the fields would be built again and what was typed would be gone. `open` is the form's open state, `compact` the layout now.
 */
export function useFormLayout(open: boolean, compact: boolean) {
  const [held, setHeld] = useState(compact);
  if (!open && held !== compact) setHeld(compact);
  return open ? held : compact;
}
