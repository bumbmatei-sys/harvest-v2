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

/**
 * AI-1c hard caps. Placeholder values until the founder sets AI-0 budgets; every cap must stay set, because an unset cap means
 * "unlimited" to the policy library. Money is in micro-USD (millionths of a dollar). Days and months are UTC.
 */
export const ASSISTANT_USAGE_POLICY = {
  maxInputTokens: 32_000,
  maxOutputTokens: 4_096,
  maxEstimatedMicroUsd: 250_000,
  dailyPerson: { tokens: 400_000, microUsd: 2_000_000 },
  monthlyMinistry: { tokens: 10_000_000, microUsd: 50_000_000 },
  maxConcurrentMinistryRuns: 4,
  maxToolSteps: 8,
} as const;
export type AssistantUsagePolicy = {
  maxInputTokens: number; maxOutputTokens: number; maxEstimatedMicroUsd: number;
  dailyPerson: { tokens: number; microUsd: number }; monthlyMinistry: { tokens: number; microUsd: number };
  maxConcurrentMinistryRuns: number; maxToolSteps: number;
};
