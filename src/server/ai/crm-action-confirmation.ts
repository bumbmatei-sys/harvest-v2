import "server-only";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { message } from "../../i18n/messages";
import { getAuth } from "../auth-instance";
import { verifyOrigin } from "../http";
import { AccessError } from "../permissions";
import { assistantFeatures } from "./config";
import { parseCrmActionProposal, previewCrmAction } from "./crm-action-preview";
import { decideToolApproval, executeCrmTool, requestToolApproval } from "./crm-tools";

const lifetimeMs = 120_000;
const tokenFormat = z.tuple([z.uuid(), z.string().regex(/^\d{13}$/), z.string().regex(/^[a-f0-9]{64}$/)]);
const invalid = () => new AccessError(403, message("Errors.assistantApprovalInvalid"));
const expired = () => new AccessError(409, message("Errors.assistantApprovalExpired"), { reason: "approval_expired" });
type Session = { userId: string; sessionId: string };
type Step = { kind: "review" } | { kind: "decide"; challenge: string; choice: "approve" | "reject" }
  | { kind: "execute"; credential: string };
type Call = { db: Database; request: Request; workspaceId: string; proposal: unknown };
type Summary = Awaited<ReturnType<typeof previewCrmAction>>;
type ProofVerifier = (request: Request, session: Session, step: Step) => Promise<boolean>;
type VerifiedAction = { db: Database; session: Session; proposal: ReturnType<typeof parseCrmActionProposal>;
  id: string; deadline: number; summary: Summary };

/** Server contract for a future approval card. There is deliberately no registered proof verifier or HTTP route. */
export function createCrmActionConfirmations({ signingKey, verifyPerson }: {
  signingKey: Uint8Array;
  verifyPerson?: ProofVerifier;
}) {
  if (signingKey.byteLength < 32) throw new Error("CRM_CONFIRMATION_SIGNING_KEY_REQUIRED");
  const key = Buffer.from(signingKey);

  async function person(request: Request, step: Step): Promise<Session> {
    if (process.env.NODE_ENV === "production" || !assistantFeatures().toolExecution || !verifyPerson) {
      throw new AccessError(404, message("Errors.assistantToolUnavailable"));
    }
    if (request.method !== "POST") throw invalid();
    verifyOrigin(request);
    const active = await getAuth().api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
    if (!active?.user.id || !active.session.id || active.session.userId !== active.user.id) {
      throw new AccessError(401, message("Errors.signInToContinue"));
    }
    const session = { userId: active.user.id, sessionId: active.session.id };
    if (!await verifyPerson(request, session, step)) throw invalid();
    return session;
  }

  function sign(step: "decide" | "execute" | "ledger", id: string, deadline: number, session: Session, summary: Summary) {
    return createHmac("sha256", key).update(JSON.stringify([
      "harvest.crm-action-confirmation.v1", step, id, deadline, session.userId, session.sessionId,
      summary.workspaceId, summary.action, summary.argumentsHash, summary.expectedVersion, summary.reviewHash,
    ])).digest();
  }

  function token(step: "decide" | "execute", id: string, deadline: number, session: Session, summary: Summary) {
    return `${id}.${deadline}.${sign(step, id, deadline, session, summary).toString("hex")}`;
  }

  async function withCredential<T>(step: Exclude<Step, { kind: "review" }>, input: Call, run: (action: VerifiedAction) => Promise<T>) {
    const credential = step.kind === "decide" ? step.challenge : step.credential;
    const session = await person(input.request, step);
    if (typeof credential !== "string" || credential.length !== 115) throw invalid();
    const parsed = tokenFormat.safeParse(credential.split("."));
    if (!parsed.success) throw invalid();
    const [id, stamp, signature] = parsed.data;
    const deadline = Number(stamp);
    const proposal = parseCrmActionProposal(input.proposal);
    return input.db.transaction(async (tx) => {
      const db = tx as unknown as Database;
      const summary = await previewCrmAction({ db, userId: session.userId, workspaceId: input.workspaceId }, proposal);
      if (!timingSafeEqual(Buffer.from(signature, "hex"), sign(step.kind, id, deadline, session, summary))) throw invalid();
      if (Date.now() >= deadline) throw expired();
      // The ledger and its expiry trigger use the database clock. Check it too, so a slower app clock
      // near the deadline gets the same expired answer instead of a failed ledger insert.
      const { rows: [clock] } = await db.execute<{ expired: boolean }>(
        sql`select statement_timestamp() >= ${new Date(deadline).toISOString()}::timestamptz as expired`);
      if (clock?.expired !== false) throw expired();
      return run({ db, session, proposal, id, deadline, summary });
    }, { isolationLevel: "serializable" });
  }

  return {
    async review(input: Call) {
      const session = await person(input.request, { kind: "review" });
      const summary = await previewCrmAction({ db: input.db, userId: session.userId, workspaceId: input.workspaceId }, input.proposal);
      const deadline = Date.now() + lifetimeMs;
      return { summary, challenge: token("decide", randomUUID(), deadline, session, summary), expiresAt: new Date(deadline).toISOString() };
    },
    decide(input: Call, challenge: string, rawChoice: unknown) {
      const choice = z.enum(["approve", "reject"]).parse(rawChoice);
      return withCredential({ kind: "decide", challenge, choice }, input, async ({ db, session, proposal, id, deadline, summary }) => {
        // The challenge ID is the primary key in the existing ledger. Insert and decide together,
        // so an unused challenge leaves no database state and competing decisions cannot both win.
        const binding = sign("ledger", id, deadline, session, summary).toString("hex");
        await requestToolApproval(db, session.userId, summary.workspaceId, proposal.tool, proposal.args, { id, expiresAt: new Date(deadline), binding });
        const result = await decideToolApproval(db, session.userId, summary.workspaceId, id, choice);
        return { status: result.status, execution: result.status === "approved" ? token("execute", id, deadline, session, summary) : null };
      });
    },
    execute(input: Call, credential: string) {
      return withCredential({ kind: "execute", credential }, input, ({ db, session, proposal, id, deadline, summary }) => {
        const verifiedReviewBinding = sign("ledger", id, deadline, session, summary).toString("hex");
        return executeCrmTool(db, session.userId, summary.workspaceId, proposal.tool, proposal.args, { approvalId: id, verifiedReviewBinding });
      });
    },
  };
}
