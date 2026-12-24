/** Local storage entries that hold a person's own unsaved work; signing out removes them. */
export const unsavedPagePrefix = "harvest-page-unsaved:";
export function forgetUnsavedWork(storage: Storage) {
  for (const key of Object.keys(storage)) if (key.startsWith(unsavedPagePrefix)) storage.removeItem(key);
}
