/**
 * Saving a short quick-create drawer as a draft: one create, then whatever the create cannot carry (who can join, a picture, a project link). What was
 * created is remembered, so a retry runs only the steps still missing and never creates a second one; an unknown outcome is reported as "may be there".
 */
import { mayHaveArrived, type Result } from "./quick-note";

export type Draft = { id: string; version: number; done: readonly string[] };
export type Step = { id: "join" | "picture" | "project"; run: (draft: Draft) => Promise<{ ok: true; version?: number } | { ok: false; error: string }> };
export type DraftSave = { ok: true; draft: Draft } | { ok: false; draft: Draft | null; error: string; maybeSaved: boolean; failed?: Step["id"] };

export async function saveDraft(create: () => Promise<Result<{ id?: string; version?: number }>>, steps: readonly Step[], existing: Draft | null, /** The last try's outcome was unknown. */ unsure = false): Promise<DraftSave> {
  let draft = existing;
  if (!draft) {
    const made = await create();
    if (!made.ok || !made.data.id) {
      // After an unknown outcome, a conflict means the first try did arrive.
      return { ok: false, draft: null, error: made.ok ? "" : made.error, maybeSaved: mayHaveArrived(made) || (unsure && !made.ok && made.status === 409) };
    }
    draft = { id: made.data.id, version: made.data.version ?? 0, done: [] };
  }
  for (const step of steps) {
    if (draft.done.includes(step.id)) continue;
    const result = await step.run(draft);
    if (!result.ok) return { ok: false, draft, error: result.error, maybeSaved: false, failed: step.id };
    draft = { ...draft, version: result.version ?? draft.version, done: [...draft.done, step.id] };
  }
  return { ok: true, draft };
}
