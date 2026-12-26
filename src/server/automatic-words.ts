import "server-only";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { runAutomaticSteps, type AutomaticWords } from "./automatic-steps";

export const automaticWords: AutomaticWords = {
  followUpTask: message("AutomaticSteps.made.followUpTask"),
  thanksTask: message("AutomaticSteps.made.thanksTask"),
  thanksTaskBody: message("AutomaticSteps.made.thanksTaskBody"),
  reportTitle: (project) => message("AutomaticSteps.made.reportTitle", { project }),
  reportHeadings: (["happened", "people", "money", "next"] as const).map((part) => message(`AutomaticSteps.made.reportHeadings.${part}`)),
};

/** For the screens that make what is due when they open (Tasks, Docs): only for an owner or admin, and never in the way of the screen. */
export async function runDueSteps(db: Database, user: string, tenantId: string, role: string) {
  if (role !== "owner" && role !== "admin") return;
  try { await runAutomaticSteps(db, user, tenantId, automaticWords); }
  catch (error) { console.error("automatic_steps_failed", { message: error instanceof Error ? error.name : "unknown" }); }
}
