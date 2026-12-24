"use client";
import { useCallback, useRef, useState } from "react";
import type { ComposerState } from "@/lib/social/composer-state";
import { carryPictures, type Written } from "@/lib/social/history";

// Undo and redo of what is written (the text, the thread, each network's own version and the shared options), never of uploads or chosen accounts.
// Pictures added or taken off since the undone step stay with their post (lib/social/history).
type Step = { to: Written; from: Written };
const written = ({ content, thread, media, destinations, shared }: ComposerState): Written => ({ content, thread, media, destinations, shared });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pause = 700, depth = 100;

export function useTextHistory(state: ComposerState, setState: (change: (current: ComposerState) => ComposerState) => void) {
  const [past, setPast] = useState<Step[]>([]), [future, setFuture] = useState<Step[]>([]);
  const last = useRef(0);
  /** A change made by hand: typing that follows within a moment joins the same step. */
  const change = useCallback((next: (current: ComposerState) => ComposerState) => {
    const before = written(state), after = written(next(state));
    if (!same(before, after)) {
      const now = Date.now();
      if (now - last.current > pause) setPast((all) => [...all, { to: before, from: after }].slice(-depth));
      // Pictures added between two typed changes are not part of the step: they go into what it returns to as well.
      else setPast((all) => all.map((step, index) => index === all.length - 1 ? { to: carryPictures(step.to, step.from, before), from: after } : step));
      last.current = now; setFuture([]);
    }
    setState(next);
  }, [state, setState]);
  const step = (from: Step[], keep: React.Dispatch<React.SetStateAction<Step[]>>, take: React.Dispatch<React.SetStateAction<Step[]>>) => {
    const target = from.at(-1);
    if (!target) return;
    const now = written(state), restored = carryPictures(target.to, target.from, now);
    take((all) => all.slice(0, -1)); keep((all) => [...all, { to: now, from: restored }]); last.current = 0;
    setState((current) => ({ ...current, ...restored }));
  };
  return { change, canUndo: past.length > 0, canRedo: future.length > 0, undo: () => step(past, setFuture, setPast), redo: () => step(future, setPast, setFuture) };
}
