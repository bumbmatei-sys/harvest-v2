"use client";
import { useCallback, useRef, useState } from "react";
import type { ComposerState } from "@/lib/social/composer-state";

// Undo and redo of what is written (the text, the thread, each network's own version and the shared options), never of uploads or chosen accounts.
type Written = Pick<ComposerState, "content" | "thread" | "destinations" | "shared">;
const written = ({ content, thread, destinations, shared }: ComposerState): Written => ({ content, thread, destinations, shared });
const same = (a: Written, b: Written) => JSON.stringify(a) === JSON.stringify(b);
const pause = 700, depth = 100;

export function useTextHistory(state: ComposerState, setState: (change: (current: ComposerState) => ComposerState) => void) {
  const [past, setPast] = useState<Written[]>([]), [future, setFuture] = useState<Written[]>([]);
  const last = useRef(0);
  /** A change made by hand: typing that follows within a moment joins the same step. */
  const change = useCallback((next: (current: ComposerState) => ComposerState) => {
    const before = written(state), after = next(state);
    if (!same(before, written(after))) {
      const now = Date.now();
      if (now - last.current > pause) setPast((all) => [...all, before].slice(-depth));
      last.current = now; setFuture([]);
    }
    setState(next);
  }, [state, setState]);
  const step = (from: Written[], keep: React.Dispatch<React.SetStateAction<Written[]>>, take: React.Dispatch<React.SetStateAction<Written[]>>) => {
    const target = from.at(-1);
    if (!target) return;
    take((all) => all.slice(0, -1)); keep((all) => [...all, written(state)]); last.current = 0;
    setState((current) => ({ ...current, ...target }));
  };
  return { change, canUndo: past.length > 0, canRedo: future.length > 0, undo: () => step(past, setFuture, setPast), redo: () => step(future, setPast, setFuture) };
}
