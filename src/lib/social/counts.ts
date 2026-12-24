import type { CharacterCount } from "./characters";

/** A count is worth showing only as the limit comes near: from 80% of it. */
export const nearLimit = (count: CharacterCount) => count.limit !== null && count.used >= count.limit * 0.8;
export const overBy = (count: CharacterCount) => count.limit === null ? 0 : Math.max(0, count.used - count.limit);
