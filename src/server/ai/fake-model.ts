import "server-only";

import type { ModelAdapter, ModelAdapterEvent, ModelCapabilities } from "./runtime";

export const fakeModelCapabilities = {
  inputModalities: ["text"],
  streaming: true,
  structuredOutput: true,
  toolProposals: true,
  maxOutputTokens: 4096,
} as const satisfies ModelCapabilities;

type FakeStep = ModelAdapterEvent | { type: "wait"; ms: number } | { type: "fail" };

function pause(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/** The script is server-owned synthetic data. The fake never echoes its inputs. */
export function fakeModel(steps: readonly FakeStep[] = [{ type: "text", text: "Synthetic response" }]): ModelAdapter {
  return {
    async *generate({ signal }) {
      for (const step of steps) {
        signal.throwIfAborted();
        if (step.type === "fail") throw new Error("FAKE_PROVIDER_FAILURE");
        if (step.type === "wait") await pause(step.ms, signal);
        else {
          yield step;
          if (step.type === "finish") return;
        }
      }
      yield { type: "finish" };
    },
  };
}
