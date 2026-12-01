import "server-only";

import { z } from "zod";
import { assistantFeatures } from "./config";

const json = z.json();
export type ModelJson = z.infer<typeof json>;
export type ModelModality = "text" | "image" | "audio" | "video" | "document";

export type ModelMessage = {
  role: "system" | "user" | "assistant";
  parts: ReadonlyArray<
    | { kind: "text"; text: string }
    | { kind: Exclude<ModelModality, "text">; mediaType: string; bytes: Uint8Array }
  >;
};

export type ModelCapabilities = {
  inputModalities: readonly ModelModality[];
  streaming: boolean;
  structuredOutput: boolean;
  toolProposals: boolean;
  maxOutputTokens: number;
};

const usage = z.strictObject({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
});
export type ModelUsage = z.infer<typeof usage>;

export type ModelAdapterInput = {
  model: string;
  messages: readonly ModelMessage[];
  streaming: boolean;
  maxOutputTokens: number;
  outputSchema?: z.core.JSONSchema.JSONSchema;
  tools: ReadonlyArray<{ name: string; description: string; inputSchema: z.core.JSONSchema.JSONSchema }>;
  signal: AbortSignal;
};

const adapterEvent = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("text"), text: z.string().min(1) }),
  z.strictObject({ type: z.literal("structured"), value: z.unknown() }),
  z.strictObject({ type: z.literal("tool-proposal"), name: z.string(), args: z.unknown() }),
  z.strictObject({ type: z.literal("finish"), usage: usage.optional() }),
]);
export type ModelAdapterEvent = z.infer<typeof adapterEvent>;

/** Adapters receive data and schemas. They receive no actor, database, or callable tool. */
export interface ModelAdapter {
  generate(input: ModelAdapterInput): AsyncIterable<ModelAdapterEvent>;
}

type ConfiguredModel = {
  provider: string;
  model: string;
  capabilities: ModelCapabilities;
} & ({ transport: "fake"; adapter: ModelAdapter } | { transport: "live" });

export type ModelConfiguration = {
  models: ReadonlyMap<string, ConfiguredModel>;
  defaultModel: string;
  profiles?: ReadonlyMap<string, string>;
  fallbackModel?: string;
  timeoutMs: number;
  maxOutputTokens: number;
};

type ProposalDefinition = { name: string; description: string; input: z.ZodType };
export type ModelRequest = {
  messages: readonly ModelMessage[];
  profile?: string;
  streaming?: boolean;
  output?: z.ZodType;
  proposals?: readonly ProposalDefinition[];
  signal?: AbortSignal;
};

type ErrorCode =
  | "assistant_disabled" | "model_unavailable" | "live_models_disabled" | "unsupported_capability"
  | "invalid_configuration" | "invalid_model_output" | "unknown_tool" | "provider_error"
  | "cancelled" | "timeout";

type Event =
  | { type: "text"; text: string }
  | { type: "structured"; value: ModelJson }
  | { type: "tool-proposal"; name: string; args: ModelJson }
  | { type: "finish"; provider: string; model: string; usage?: ModelUsage }
  | { type: "error"; code: ErrorCode };

export type ModelEvent = Event & { sequence: number };
type FinishEvent = Extract<Event, { type: "finish" }>;
type AttemptEvent = Extract<Event, { type: "text" | "tool-proposal" }> |
  { type: "completed"; structured?: ModelJson; finish: FinishEvent };

class ModelFailure extends Error {
  constructor(readonly code: ErrorCode) { super(code); }
}

function compatible(model: ConfiguredModel, request: ModelRequest, tokenLimit: number) {
  const caps = model.capabilities;
  return tokenLimit <= caps.maxOutputTokens &&
    (!request.streaming || caps.streaming) &&
    (!request.output || caps.structuredOutput) &&
    (!request.proposals?.length || caps.toolProposals) &&
    request.messages.every(message => message.parts.every(part => caps.inputModalities.includes(part.kind)));
}

function validatedJson(schema: z.ZodType, value: unknown): ModelJson {
  const input = json.safeParse(value);
  if (!input.success) throw new ModelFailure("invalid_model_output");
  // Check original keys before Zod's JSON normalization can drop reserved object keys.
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ModelFailure("invalid_model_output");
  const output = json.safeParse(parsed.data);
  if (!output.success) throw new ModelFailure("invalid_model_output");
  return output.data;
}

async function nextEvent(iterator: AsyncIterator<ModelAdapterEvent>, signal: AbortSignal) {
  signal.throwIfAborted();
  let onAbort: () => void = () => {};
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    const read = Promise.resolve().then(() => {
      signal.throwIfAborted();
      return iterator.next();
    });
    const next = await Promise.race([read, aborted]);
    signal.throwIfAborted();
    return next;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function* generate(model: Extract<ConfiguredModel, { transport: "fake" }>, request: ModelRequest,
  maxOutputTokens: number, signal: AbortSignal): AsyncGenerator<AttemptEvent> {
  const proposals = new Map(request.proposals?.map(tool => [tool.name, tool]));
  if (proposals.size !== (request.proposals?.length ?? 0) || (request.output && proposals.size)) {
    throw new ModelFailure("invalid_configuration");
  }

  let input: ModelAdapterInput;
  try {
    input = {
      model: model.model, messages: request.messages, streaming: request.streaming ?? false, maxOutputTokens, signal,
      outputSchema: request.output && z.toJSONSchema(request.output, { io: "input" }),
      tools: Array.from(proposals.values(), ({ name, description, input: schema }) =>
        ({ name, description, inputSchema: z.toJSONSchema(schema, { io: "input" }) })),
    };
  } catch {
    throw new ModelFailure("invalid_configuration");
  }

  let iterator: AsyncIterator<ModelAdapterEvent> | undefined;
  let structured: ModelJson | undefined;
  try {
    signal.throwIfAborted();
    iterator = model.adapter.generate(input)[Symbol.asyncIterator]();
    for (;;) {
      const next = await nextEvent(iterator, signal);
      if (next.done) throw new ModelFailure("invalid_model_output");
      const parsed = adapterEvent.safeParse(next.value);
      if (!parsed.success) throw new ModelFailure("invalid_model_output");
      const event = parsed.data;
      switch (event.type) {
        case "text":
          if (request.output) throw new ModelFailure("invalid_model_output");
          yield event;
          break;
        case "structured":
          if (!request.output || structured !== undefined) throw new ModelFailure("invalid_model_output");
          structured = validatedJson(request.output, event.value);
          break;
        case "tool-proposal": {
          const definition = proposals.get(event.name);
          if (!definition) throw new ModelFailure("unknown_tool");
          yield { type: event.type, name: definition.name, args: validatedJson(definition.input, event.args) };
          break;
        }
        case "finish":
          if (request.output && structured === undefined) throw new ModelFailure("invalid_model_output");
          yield { type: "completed", structured,
            finish: { type: "finish", provider: model.provider, model: model.model, usage: event.usage } };
          return;
      }
    }
  } finally {
    // Cleanup is best effort. A stuck adapter must not hold open the caller's timeout or cancel path.
    void Promise.resolve().then(() => iterator?.return?.()).catch(() => undefined);
  }
}

/** At most one fallback, for an all-text request (no media, structured output or proposals) before any output was delivered. */
export function runModel(config: ModelConfiguration, request: ModelRequest): AsyncIterableIterator<ModelEvent> {
  const abort = new AbortController();
  const events = runModelEvents(config, request, abort);
  return {
    next: () => events.next(),
    return: () => {
      abort.abort("closed");
      return events.return(undefined);
    },
    throw: (error: unknown) => {
      abort.abort("closed");
      return events.throw(error);
    },
    [Symbol.asyncIterator]() { return this; },
  };
}

async function* runModelEvents(config: ModelConfiguration, request: ModelRequest, abort: AbortController): AsyncGenerator<ModelEvent> {
  const features = assistantFeatures();
  let sequence = 0;
  const ordered = (event: Event): ModelEvent => ({ ...event, sequence: sequence++ });
  if (!features.assistant) {
    yield ordered({ type: "error", code: "assistant_disabled" });
    return;
  }
  if (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs < 1 || config.timeoutMs > 120_000 ||
      !Number.isSafeInteger(config.maxOutputTokens) || config.maxOutputTokens < 1) {
    yield ordered({ type: "error", code: "invalid_configuration" });
    return;
  }
  const key = request.profile === undefined ? config.defaultModel : config.profiles?.get(request.profile);
  const primary = key === undefined ? undefined : config.models.get(key);
  if (!primary || primary.transport === "live") {
    yield ordered({ type: "error", code: primary && !features.liveModels ? "live_models_disabled" : "model_unavailable" });
    return;
  }
  // Media never moves to a second provider: only an all-text request without structured output or proposals may fall back.
  const textOnly = request.messages.every(message => message.parts.every(part => part.kind === "text"));
  const fallback = config.fallbackModel && config.fallbackModel !== key && textOnly && !request.output && !request.proposals?.length
    ? config.models.get(config.fallbackModel) : undefined;

  const cancel = () => abort.abort("cancelled");
  if (request.signal?.aborted) cancel();
  else request.signal?.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(() => abort.abort("timeout"), config.timeoutMs);
  let code: ErrorCode = "unsupported_capability";
  let completed: Extract<AttemptEvent, { type: "completed" }> | undefined;
  try {
    attempts: for (const model of [primary, fallback]) {
      if (abort.signal.aborted) break;
      if (!model || model.transport !== "fake" || !compatible(model, request, config.maxOutputTokens)) continue;
      try {
        for await (const event of generate(model, request, config.maxOutputTokens, abort.signal)) {
          abort.signal.throwIfAborted();
          if (event.type === "completed") {
            completed = event;
            break attempts;
          }
          yield ordered(event);
        }
      } catch (error) {
        code = error instanceof ModelFailure ? error.code : "provider_error";
        if (sequence !== 0 || code !== "provider_error") break;
      }
    }
  } finally {
    clearTimeout(timer);
    request.signal?.removeEventListener("abort", cancel);
    if (abort.signal.aborted) code = abort.signal.reason === "timeout" ? "timeout" : "cancelled";
    // Closing an abandoned stream also asks the transport to stop generation.
    else if (!completed) abort.abort("ended");
  }
  if (abort.signal.reason === "closed") return;
  if (completed) {
    if (completed.structured !== undefined) yield ordered({ type: "structured", value: completed.structured });
    yield ordered(completed.finish);
  } else {
    yield ordered({ type: "error", code });
  }
}
