// "Times usual" (Harvest Mobile M18): how a post did against its own account's usual result in the same period. The server computes it from the
// analytics it already holds; nothing is estimated. The usual value is the median of the account's posts that reported the same figure.

/** Fewer posts than this and there is no "usual" to compare with. */
export const usualMinimumPosts = 3;
/** Only a post clearly above its usual is labelled; at or below this multiple nothing is shown. */
export const usualShowFrom = 1.5;

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The post's value as a multiple of its account's median, rounded to one decimal; null when the account has too few posts with this figure, the
 * median is not positive, or the post is not clearly above its usual.
 */
export function timesUsual(value: number, accountValues: readonly number[]): number | null {
  if (accountValues.length < usualMinimumPosts || !Number.isFinite(value)) return null;
  const usual = median(accountValues);
  if (usual === null || usual <= 0) return null;
  const multiple = Math.round((value / usual) * 10) / 10;
  return multiple >= usualShowFrom ? multiple : null;
}
