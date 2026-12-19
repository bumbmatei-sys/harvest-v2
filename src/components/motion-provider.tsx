"use client";
import { MotionConfig } from "motion/react";

/** One motion setup for the whole app (U01-08): every motion component below it follows the system's reduced-motion setting, so none needs its own. */
export function MotionProvider({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
