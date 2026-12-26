"use client";
import { useState } from "react";
import { commit, redo, startHistory, undo, type History } from "@/lib/crm-forms";
import type { CatalogForm } from "@/lib/catalog";

/** A row's server id is not an edit: two forms that differ only by ids are the same step. */
const content = (form: CatalogForm) => JSON.stringify(form, (key, value) => (key === "id" ? undefined : value));

/** Undo and redo over the course form, without a second copy of the form: every new content of `form` becomes a step, typing in one go. */
/** `epoch` starts the history again when it changes: after publishing, an older address or visibility can no longer be saved. */
export function useFormHistory(form: CatalogForm, apply: (next: CatalogForm) => boolean, epoch: string) {
  const [history, setHistory] = useState<History<CatalogForm>>(() => startHistory(form)), [begun, setBegun] = useState(epoch);
  if (begun !== epoch) { setBegun(epoch); setHistory(startHistory(form)); }
  else if (history.present !== form) {
    // eslint-disable-next-line react-hooks/purity -- the time only groups a burst of typing into one step
    setHistory(content(history.present) === content(form) ? { ...history, present: form } : commit(history, form, Date.now(), "edit"));
  }
  function step(move: typeof undo) {
    const next = move(history);
    if (next === history) return;
    // A row keeps the id it has now, so saving an older step updates it instead of adding it again.
    const withIds = <T extends { key: string; id?: string }>(rows: T[], now: T[]) => rows.map((row) => ({ ...row, id: now.find((other) => other.key === row.key)?.id ?? row.id }));
    const value: CatalogForm = { ...next.present, lessons: withIds(next.present.lessons, form.lessons), sections: withIds(next.present.sections, form.sections), levels: withIds(next.present.levels, form.levels) };
    if (apply(value)) setHistory({ ...next, present: value });
  }
  return { canUndo: history.past.length > 0, canRedo: history.future.length > 0, undo: () => step(undo), redo: () => step(redo) };
}
