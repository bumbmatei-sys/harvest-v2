/** A "no" the person still stands by, as the person page reads it. */
export type Refusal = { purpose: string; channel: string | null; at: string };

/**
 * The "no" that stops a new yes from being saved, if any. A "no" wins: a yes clears only the "no" of the way it is given
 * by, and only when dated after it. A yes by a way with no open "no", while another way has one, would change nothing.
 */
export function blockingRefusal(refused: readonly Refusal[], purpose: string, channel: string, when: number) {
  const standing = refused.filter((item) => item.purpose === purpose), own = standing.find((item) => item.channel === channel);
  return own ? (when <= Date.parse(own.at) ? own : undefined) : standing[0];
}
