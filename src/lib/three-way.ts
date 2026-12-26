/**
 * A save names what the editor started from (`was`). A field the person did not touch keeps what is stored now; a field changed only by them takes
 * their value; a field both changed, to different values, is a clash and nothing is decided for them.
 */
export function threeWay<T extends object>(was: Partial<T>, mine: T, stored: Partial<T>) {
  const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const value = { ...mine }, clashes: (keyof T)[] = [];
  for (const key of Object.keys(mine) as (keyof T)[]) {
    if (!(key in was) || same(stored[key], mine[key])) continue;
    if (same(mine[key], was[key])) value[key] = stored[key] as T[keyof T];
    else if (!same(stored[key], was[key])) clashes.push(key);
  }
  return { value, clashes };
}

/** The answer to the question: what only one side changed is kept from both, and the choice is only about what both changed. */
export function settle<T extends object>(was: Partial<T>, mine: T, theirs: T, keep: "mine" | "theirs"): T {
  const { value, clashes } = threeWay(was, mine, theirs);
  if (keep === "theirs") for (const key of clashes) value[key] = theirs[key];
  return value;
}
