import "server-only";

import { fakeModel, fakeModelCapabilities } from "./fake-model";
import type { ModelConfiguration } from "./runtime";
import type { UsagePrice } from "./usage";

/**
 * The server-owned model configuration for assistant runs. Only the synthetic fake is configured until the AI-0 provider
 * decisions are made; a live entry would stay unavailable while HARVEST_AI_LIVE_MODELS is off. No fallback model is configured,
 * and the runtime never moves pictures or files to a second provider in any case.
 */
export type AssistantModels = { configuration: ModelConfiguration; prices: ReadonlyMap<string, UsagePrice> };

const FAKE = "harvest-fake";

export function assistantModels(): AssistantModels {
  return {
    configuration: {
      models: new Map([[FAKE, {
        provider: "harvest", model: FAKE, transport: "fake" as const, capabilities: fakeModelCapabilities,
        adapter: fakeModel([
          { type: "text", text: "Synthetic response" },
          { type: "finish", usage: { inputTokens: 0, outputTokens: 0 } },
        ]),
      }]]),
      defaultModel: FAKE,
      timeoutMs: 60_000,
      maxOutputTokens: fakeModelCapabilities.maxOutputTokens,
    },
    prices: new Map([[FAKE, { inputMicroUsdPerMillion: 0, outputMicroUsdPerMillion: 0 }]]),
  };
}
