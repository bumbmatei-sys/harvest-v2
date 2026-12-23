/** Harvest-owned: the device's Back closes the open lesson instead of leaving the course (the shell's use-back-closes does the same for its drawers). */
"use client";
import { useEffect, useRef } from "react";

// The shell's history entry: a lesson opened from one of its drawers takes that entry over, so one Back is enough.
const marker = "harvestLayer";
export function useLessonBack(open: boolean, close: () => void) {
  const pushed = useRef(false), ours = useRef(false), latest = useRef(close);
  useEffect(() => { latest.current = close; });
  useEffect(() => {
    if (open && !pushed.current) {
      pushed.current = true;
      if (!window.history.state?.[marker]) window.history.pushState({ ...window.history.state, [marker]: true }, "");
    } else if (!open && pushed.current) {
      pushed.current = false;
      if (window.history.state?.[marker]) { ours.current = true; window.history.back(); }
    }
  }, [open]);
  useEffect(() => {
    function back() {
      if (ours.current) { ours.current = false; return; }
      if (pushed.current && !window.history.state?.[marker]) { pushed.current = false; latest.current(); }
    }
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
}
