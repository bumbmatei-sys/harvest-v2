/**
 * Sending a hosted form. A page is given a proof that lasts ten minutes and counts for one response, so the sender renews it without touching what was
 * typed: before a next response, when it is about to run out, and once when the server turns it down. A send that lost its connection keeps the same
 * proof, so the server can see it is the same response and stores it once.
 */
export type Sendable = { proof: string; /** When the form was shown open (Free plan), signed by the server. */ opened?: string; ministryName: string | null; blocks: { id: string; type: string; label?: string; text?: string }[]; newsletter?: unknown };
/** The server turned the response down: the proof ran out or was used, or the form was published again (404) while it was being filled in. */
const turnedDown = [400, 404, 409];

/** Renewed a minute before the server's ten are over. */
export const proofRenewAfter = 9 * 60_000;
/** A response sent sooner than a second after its proof counts as spam. */
export const proofSettle = 1_100;

export function createFormSender<M extends Sendable>({ first, load, post, onRenewed, now = Date.now, wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms)) }: {
  first: M; load: () => Promise<M | "busy" | "unavailable" | "paused">; post: (manifest: M, answers: unknown) => Promise<{ ok: boolean; status: number }>;
  /** The page shows what the renewal brought (a changed question or consent text). */ onRenewed: (manifest: M) => void;
  now?: () => number; wait?: (ms: number) => Promise<void>;
}) {
  let manifest = first, since = now(), spent = false, unanswered = false;
  // What decides whether a new version may be sent as it is: the same questions and the same words agreed to. A corrected title or label may.
  const asked = (from: M) => JSON.stringify([from.ministryName, from.newsletter ?? null, from.blocks.map((block) => block.type === "consent" ? [block.id, block.label, block.text] : [block.id, block.type])]);
  /** Only the questions the current form has: the server refuses an answer to a question it no longer asks. */
  const current = (answers: unknown) => Object.fromEntries(Object.entries(answers as Record<string, unknown>).filter(([id]) => manifest.blocks.some((block) => block.id === id)));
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
    try { return await post(manifest, current(answers)); } catch (error) { unanswered = true; throw error; }
  }
  return {
    async send(answers: unknown) {
      if (spent || (!unanswered && now() - since >= proofRenewAfter)) { if (!await renew()) throw new Error("CHANGED"); }
      let response = await attempt(answers);
      // Turned down: one new proof, and the same answers once more. A form that is gone stops here, with what was typed still on screen.
      if (turnedDown.includes(response.status)) {
        if (!await renew()) throw new Error("CHANGED");
        response = await attempt(answers);
      }
      if (!response.ok) throw new Error(String(response.status));
      spent = true;
    },
  };
}
