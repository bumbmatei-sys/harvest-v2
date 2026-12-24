/** The value of the "New …" / "Create …" row in a RecordPicker. */
export const pickerCreateRow = "create-new";

/**
 * The row Enter takes. The one the person moved to or pointed at, while it is still in the list; else the first person or record, and the
 * "New …" row only when there is nobody to pick or the person went to it themselves.
 */
export function pickerHighlight({ active, moved, ids, creates }: { active: string; moved: boolean; ids: readonly string[]; creates: boolean }) {
  if (active === pickerCreateRow && creates && moved) return active;
  if (ids.includes(active)) return active;
  return ids[0] ?? (creates ? pickerCreateRow : "");
}
