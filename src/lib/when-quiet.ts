/**
 * Work for later (founder, 2 Jan 2027: the first opening must not carry it). Nothing here runs while a page is loading or being used.
 */
export const QUIET_MS = 5_000;
const uses = ["pointerdown", "pointermove", "keydown", "touchstart", "wheel", "scroll"] as const;

/** Runs `run` once the page is complete and nobody has touched it for `QUIET_MS`. Returns a way to call it off. */
export function whenQuiet(run: () => void): () => void {
  let timer: number | undefined;
  const wait = () => { window.clearTimeout(timer); timer = window.setTimeout(() => { stop(); run(); }, QUIET_MS); };
  const start = () => { uses.forEach((name) => window.addEventListener(name, wait, { capture: true, passive: true })); wait(); };
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener("load", start);
    uses.forEach((name) => window.removeEventListener(name, wait, { capture: true }));
  };
  if (document.readyState === "complete") start(); else window.addEventListener("load", start, { once: true });
  return stop;
}

/** For looks that answer a touch but also show at rest: at the first finger, pointer or key, or else once the page has been quiet. */
export function whenTouchedOrQuiet(run: () => void) {
  const first = ["pointerdown", "pointerover", "touchstart", "keydown"] as const;
  let done = false;
  const go = () => {
    if (done) return;
    done = true;
    first.forEach((name) => window.removeEventListener(name, go, { capture: true }));
    cancel();
    run();
  };
  const cancel = whenQuiet(go);
  first.forEach((name) => window.addEventListener(name, go, { capture: true, passive: true }));
}
