/** What someone else saved, from a refused save's answer; null when the save was refused for another reason. */
export function theirSave<T>(result: { status: number; details?: Record<string, unknown> }): T | null {
  const { reason, theirs } = result.details ?? {};
  return result.status === 409 && reason === "changed" && typeof theirs === "string" ? JSON.parse(theirs) as T : null;
}
