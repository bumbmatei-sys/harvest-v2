"use client";
import { useEffect, useRef } from "react";

/** For a "New …" link that opens in another tab (so nothing typed is lost): call the returned function on click; `onBack` runs when this tab is used again. */
export function useBackFromTab(onBack: () => void) {
  const away = useRef(false), back = useRef(onBack);
  useEffect(() => { back.current = onBack; });
  useEffect(() => {
    const focus = () => { if (away.current) back.current(); };
    window.addEventListener("focus", focus);
    return () => window.removeEventListener("focus", focus);
  }, []);
  return () => { away.current = true; };
}
