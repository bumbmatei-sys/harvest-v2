/**
 * The one place the app asks whether the person wants less motion (U01-08). Everything that moves reads it from here: the section swipe and its
 * tab slide, the scroll-chrome slide, the carousels, the sheets' own scrolling and the motion library (MotionProvider, src/components/motion-provider.tsx).
 * CSS animations and transitions already stop under this setting (globals.css); this is for the places that move things from script.
 */
export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** The system setting, read now. False on the server and where matchMedia is missing. */
export const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.(REDUCED_MOTION_QUERY).matches === true;
