/**
 * Sending a hosted form. A page is given a proof that lasts ten minutes and counts for one response, so the sender renews it without touching what was
 * typed: before a next response, when it is about to run out, and once when the server turns it down. A send that lost its connection keeps the same
 * proof, so the server can see it is the same response and stores it once.
 */
export type Sendable = { proof: string; title: string; ministryName: string | null; blocks: unknown[]; newsletter?: unknown };

/** Renewed a minute before the server's ten are over. */
export const proofRenewAfter = 9 * 60_000;
/** A response sent sooner than a second after its proof counts as spam. */
export const proofSettle = 1_100;

export function createFormSender<M extends Sendable>({ first, load, post, onRenewed, now = Date.now, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: {
  first: M; load: () => Promise<M | "busy" | "unavailable">; post: (manifest: M, answers: unknown) => Promise<{ ok: boolean; status: number }>;
  /** The page shows what the renewal brought (a changed question or consent text). */ onRenewed: (manifest: M) => void;
  now?: () => number; wait?: (ms: number) => Promise<void>;
}) {
  let manifest = first, since = now(), spent = false, unanswered = false;
  const asked = (from: M) => JSON.stringify([from.title, from.ministryName, from.blocks, from.newsletter ?? null]);
  /** A new proof. False when what the visitor agreed to is no longer what the form says: then nothing is sent until they press again. */
  async function renew() {
    const fresh = await load();
    if (typeof fresh === "string") throw new Error(fresh);
    const same = asked(fresh) === asked(manifest);
    manifest = fresh; since = now(); spent = false; unanswered = false;
    onRenewed(fresh);
    if (same) await wait(proofSettle);
    return same;
  }
  async function attempt(answers: unknown) {
    try { return await post(manifest, answers); } catch (error) { unanswered = true; throw error; }
  }
  return {
    async send(answers: unknown) {
      if (spent || (!unanswered && now() - since >= proofRenewAfter)) { if (!await renew()) throw new Error("CHANGED"); }
      let response = await attempt(answers);
      // Turned down: the proof ran out or was used. One new one, and the same answers once more.
      if (response.status === 400 || response.status === 409) {
        if (!await renew()) throw new Error("CHANGED");
        response = await attempt(answers);
      }
      if (!response.ok) throw new Error(String(response.status));
      spent = true;
    },
  };
}
