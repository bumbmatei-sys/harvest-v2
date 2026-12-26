/** Local storage entries that hold a person's own unsaved work; signing out removes them. */
export const unsavedPagePrefix = "harvest-page-unsaved:";
export function forgetUnsavedWork(storage: Storage) {
  for (const key of Object.keys(storage)) if (key.startsWith(unsavedPagePrefix)) storage.removeItem(key);
}

/** Tab storage: the name of each ministry opened here, kept to tell a removed person which one. It goes with the session. */
export const ministryNamePrefix = "harvest-ministry-name:";
export function forgetMinistryNames(storage: Storage) {
  for (const key of Object.keys(storage)) if (key.startsWith(ministryNamePrefix)) storage.removeItem(key);
}
