import "server-only";

/** Explicit opt-in in every environment. The two subordinate gates also require the assistant. */
export function assistantFeatures(env: Readonly<Record<string, string | undefined>> = process.env) {
  const assistant = env.HARVEST_ASSISTANT === "enabled";
  return {
    assistant,
    liveModels: assistant && env.HARVEST_AI_LIVE_MODELS === "enabled",
    toolExecution: assistant && env.HARVEST_AI_TOOL_EXECUTION === "enabled",
  };
}
