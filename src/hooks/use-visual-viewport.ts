"use client";
import { useEffect, useState } from "react";

/** The visible viewport while `active`: a full-screen writing window follows it, so its bottom bar stays just above the on-screen keyboard. */
export function useVisualViewport(active: boolean) {
  const [box, setBox] = useState<{ height: number; top: number } | null>(null);
  useEffect(() => {
    const view = typeof window === "undefined" ? null : window.visualViewport;
    if (!active || !view) return;
    const update = () => setBox({ height: view.height, top: view.offsetTop });
    update();
    view.addEventListener("resize", update); view.addEventListener("scroll", update);
    return () => { view.removeEventListener("resize", update); view.removeEventListener("scroll", update); };
  }, [active]);
  return active ? box : null;
}
