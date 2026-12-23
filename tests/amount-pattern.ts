/**
 * Matches an amount written as text or a number, and not the same digits inside a longer one, a hexadecimal id or a dashed id: a random id such as
 * "…a6b096900094" must not fail a "this answer does not contain 9000" check.
 */
export const amountIn = (digits: string) => new RegExp(`(?<![0-9a-f])(?<![0-9a-f]-)(?:${digits})(?![0-9a-f-])`, "i");
