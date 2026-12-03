import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { getAuth } from "../auth-instance";
import { verifyOrigin } from "../http";
import { pgCode } from "../contacts";
import { AccessError } from "../permissions";
import { assistantFeatures } from "./config";
import { parseCrmActionProposal, previewCrmAction } from "./crm-action-preview";
import { APPROVAL_TTL_MINUTES, decideToolApproval, executeConfirmedCrmTool, requestConfirmedToolApproval } from "./crm-tools";

// Founder decision (3 Dec 2026): CRM-08's 10-minute approval lifetime, counted on the database clock from review.
const defaultLifetimeMs = APPROVAL_TTL_MINUTES * 60_000;
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const tokenFormat = z.tuple([z.uuid(), z.string().regex(/^\d{13}$/), hex, hex]);
const tokenLength = 36 + 1 + 13 + 1 + 64 + 1 + 64;
const choiceInput = z.enum(["approve", "reject"]);
const invalid = () => new AccessError(403, message("Errors.assistantApprovalInvalid"));
const expired = () => new AccessError(409, message("Errors.assistantApprovalExpired"), { reason: "approval_expired" });
const reviewChanged = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "review_changed" });
type Session = { userId: string; sessionId: string };
type Step = { kind: "review" } | { kind: "decide"; challenge: string; choice: "approve" | "reject" }
  | { kind: "execute"; credential: string };
type Call = { db: Database; request: Request; workspaceId: string; proposal: unknown };
type Summary = Awaited<ReturnType<typeof previewCrmAction>>;
/** What the card shows: the server-derived summary without the binding hashes, which stay with trusted server code. */
type CardSummary = Summary extends infer S ? S extends unknown ? Omit<S, "argumentsHash" | "reviewHash"> : never : never;
type ProofVerifier = (request: Request, session: Session, step: Step) => Promise<boolean>;
type VerifiedAction = { db: Database; session: Session; proposal: ReturnType<typeof parseCrmActionProposal>;
  id: string; deadline: number; summary: Summary };

function forCard(summary: Summary): CardSummary {
  const card: Record<string, unknown> = { ...summary };
  delete card.argumentsHash;
  delete card.reviewHash;
  return card as CardSummary;
}

/** Server contract for a future approval card. There is deliberately no registered proof verifier or HTTP route. */
export function createCrmActionConfirmations({ signingKey, verifyPerson, lifetimeMs = defaultLifetimeMs }: {
  signingKey: Uint8Array;
  verifyPerson?: ProofVerifier;
  /** Shorter lifetimes are for tests. The ledger refuses anything over 10 minutes. */
  lifetimeMs?: number;
}) {
  if (signingKey.byteLength < 32) throw new Error("CRM_CONFIRMATION_SIGNING_KEY_REQUIRED");
  if (!Number.isInteger(lifetimeMs) || lifetimeMs < 1_000 || lifetimeMs > defaultLifetimeMs) throw new Error("CRM_CONFIRMATION_LIFETIME_INVALID");
  const key = Buffer.from(signingKey);

  function gate() {
    if (process.env.NODE_ENV === "production" || !assistantFeatures().toolExecution || !verifyPerson) {
      throw new AccessError(404, message("Errors.assistantToolUnavailable"));
    }
    return verifyPerson;
  }

  async function person(request: Request, step: Step): Promise<Session> {
    const verify = gate();
    if (request.method !== "POST") throw invalid();
    verifyOrigin(request);
    const active = await getAuth().api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
    if (!active?.user.id || !active.session.id || active.session.userId !== active.user.id) {
      throw new AccessError(401, message("Errors.signInToContinue"));
    }
    const session = { userId: active.user.id, sessionId: active.session.id };
    if (!await verify(request, session, step)) throw invalid();
    return session;
  }

  /** Binds everything the person reviewed, including labels and the expected record version. */
  function sign(step: "decide" | "execute" | "ledger", id: string, deadline: number, session: Session, summary: Summary) {
    return createHmac("sha256", key).update(JSON.stringify([
      "harvest.crm-action-confirmation.v1", step, id, deadline, session.userId, session.sessionId,
      summary.workspaceId, summary.action, summary.argumentsHash, summary.expectedVersion, summary.reviewHash,
    ])).digest();
  }

  /** Binds only what cannot change after review, so a changed label or version can be told apart from a forgery. */
  function signStable(step: "decide" | "execute", id: string, deadline: number, session: Session, summary: Summary) {
    return createHmac("sha256", key).update(JSON.stringify([
      "harvest.crm-action-confirmation.stable.v1", step, id, deadline, session.userId, session.sessionId,
      summary.workspaceId, summary.action, summary.argumentsHash,
    ])).digest();
  }

  function token(step: "decide" | "execute", id: string, deadline: number, session: Session, summary: Summary) {
    return [id, deadline, sign(step, id, deadline, session, summary).toString("hex"),
      signStable(step, id, deadline, session, summary).toString("hex")].join(".");
  }

  async function withCredential<T>(step: Exclude<Step, { kind: "review" }>, input: Call, run: (action: VerifiedAction) => Promise<T>) {
    const credential = step.kind === "decide" ? step.challenge : step.credential;
    const session = await person(input.request, step);
    if (typeof credential !== "string" || credential.length !== tokenLength) throw invalid();
    const parsed = tokenFormat.safeParse(credential.split("."));
    if (!parsed.success) throw invalid();
    const [id, stamp, signature, stableSignature] = parsed.data;
    const deadline = Number(stamp);
    const proposal = parseCrmActionProposal(input.proposal);
    return input.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const summary = await previewCrmAction({ db, userId: session.userId, workspaceId: input.workspaceId }, proposal);
      if (!timingSafeEqual(Buffer.from(signature, "hex"), sign(step.kind, id, deadline, session, summary))) {
        // The stable part still matches: same person, session, ministry and arguments, but what they reviewed changed.
        if (timingSafeEqual(Buffer.from(stableSignature, "hex"), signStable(step.kind, id, deadline, session, summary))) throw reviewChanged();
        throw invalid();
      }
      // The deadline, the ledger and its expiry trigger all use the database clock.
      const { rows: [clock] } = await db.execute<{ expired: boolean }>(
        sql`select statement_timestamp() >= ${new Date(deadline).toISOString()}::timestamptz as expired`);
      if (clock?.expired !== false) throw expired();
      return run({ db, session, proposal, id, deadline, summary });
    }, { isolationLevel: "serializable" }).catch((error: unknown) => {
      // A concurrent decision or execution won: the loser sees the same 409 as a changed record.
      if (["40001", "40P01"].includes(pgCode(error) ?? "")) {
        throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
      }
      throw error;
    });
  }

  /** The ledger binding for this reviewed action, refusing arguments that do not hash to the reviewed ones. */
  function binder(id: string, deadline: number, session: Session, summary: Summary) {
    return (argumentsHash: string) => {
      if (argumentsHash !== summary.argumentsHash) throw invalid();
      return sign("ledger", id, deadline, session, summary).toString("hex");
    };
  }

  return {
    async review(input: Call) {
      const session = await person(input.request, { kind: "review" });
      const summary = await previewCrmAction({ db: input.db, userId: session.userId, workspaceId: input.workspaceId }, input.proposal);
      const { rows: [clock] } = await input.db.execute<{ deadline: string }>(
        sql`select (floor(extract(epoch from statement_timestamp()) * 1000))::bigint + ${lifetimeMs}::bigint as deadline`);
      const deadline = Number(clock?.deadline);
      if (!Number.isSafeInteger(deadline)) throw new Error("CRM_CONFIRMATION_CLOCK_UNAVAILABLE");
      return { summary: forCard(summary), challenge: token("decide", randomUUID(), deadline, session, summary), expiresAt: new Date(deadline).toISOString() };
    },
    async decide(input: Call, challenge: string, rawChoice: unknown) {
      gate();
      const choice = choiceInput.parse(rawChoice);
      return withCredential({ kind: "decide", challenge, choice }, input, async ({ db, session, proposal, id, deadline, summary }) => {
        // The challenge ID is the primary key in the existing ledger. Insert and decide together,
        // so an unused challenge leaves no database state and competing decisions cannot both win.
        await requestConfirmedToolApproval(db, session.userId, summary.workspaceId, proposal.tool, proposal.args,
          { id, expiresAt: new Date(deadline), bind: binder(id, deadline, session, summary) });
        const result = await decideToolApproval(db, session.userId, summary.workspaceId, id, choice);
        return { status: result.status, execution: result.status === "approved" ? token("execute", id, deadline, session, summary) : null };
      });
    },
    execute(input: Call, credential: string) {
      return withCredential({ kind: "execute", credential }, input, ({ db, session, proposal, id, deadline, summary }) => {
        return executeConfirmedCrmTool(db, session.userId, summary.workspaceId, proposal.tool, proposal.args,
          { id, bind: binder(id, deadline, session, summary) });
      });
    },
  };
}
