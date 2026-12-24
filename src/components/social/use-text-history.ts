"use client";
import { useCallback, useRef, useState } from "react";
import type { ComposerState } from "@/lib/social/composer-state";

// Undo and redo of what is written (the text, the thread, each network's own version and the shared options), never of uploads or chosen accounts.
// The first post's pictures come back only when the undone step is what moved them, so undoing words never drops a picture added since.
type Written = Pick<ComposerState, "content" | "thread" | "media" | "destinations" | "shared">;
type Step = { to: Written; pictures: boolean };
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
      const now = Date.now(), pictures = !same(before.media, after.media);
      if (now - last.current > pause) setPast((all) => [...all, { to: before, pictures }].slice(-depth));
      else if (pictures) setPast((all) => all.map((step, index) => index === all.length - 1 ? { ...step, pictures } : step));
      last.current = now; setFuture([]);
    }
    setState(next);
  }, [state, setState]);
  const step = (from: Step[], keep: React.Dispatch<React.SetStateAction<Step[]>>, take: React.Dispatch<React.SetStateAction<Step[]>>) => {
    const target = from.at(-1);
    if (!target) return;
    take((all) => all.slice(0, -1)); keep((all) => [...all, { to: written(state), pictures: target.pictures }]); last.current = 0;
    setState((current) => ({ ...current, ...target.to, media: target.pictures ? target.to.media : current.media }));
  };
  return { change, canUndo: past.length > 0, canRedo: future.length > 0, undo: () => step(past, setFuture, setPast), redo: () => step(future, setPast, setFuture) };
}
