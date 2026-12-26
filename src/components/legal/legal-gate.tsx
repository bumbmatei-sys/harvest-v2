import "server-only";
import { legalDocuments, legalIds } from "@/content/legal/documents";
import { getDb } from "@/db/client";
import { legalPagesEnabled } from "@/lib/legal-mode";
import { pendingLegal } from "@/server/legal";
import { requestSession } from "@/server/request-session";
import { LegalPrompt } from "./legal-prompt";

/** The question, only for a signed-in person who has not agreed to the current texts. A failed read asks nothing rather than blocking the app. */
export async function LegalGate() {
  if (!legalPagesEnabled()) return null;
  const session = await requestSession().catch(() => null);
  if (!session) return null;
  const pending = await pendingLegal(getDb(), session.user.id).catch(() => []);
  // "What changed" is said only when some of the texts changed; someone who agreed to none has nothing to compare with.
  return pending.length ? <LegalPrompt texts={pending.map((id) => ({ id, version: legalDocuments[id].version, changed: pending.length < legalIds.length ? legalDocuments[id].changed : undefined }))} /> : null;
}
