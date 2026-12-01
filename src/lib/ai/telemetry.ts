import { z } from "zod";

export const AI_TELEMETRY_VERSION = 1;

const counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const identifier = z.string().regex(/^[a-z][a-z0-9._-]{0,47}$/);
// Provider model IDs often contain upper case, slashes or colons (gateway-style "provider/model",
// versioned "...-v1:0"). "@" stays excluded so an address cannot pass as an alias.
const modelId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:/+-]{0,127}$/);
const modelIdentity = z.strictObject({ provider: identifier, model: modelId });
type ModelIdentity = Readonly<z.infer<typeof modelIdentity>>;

const runRef = z.uuidv4();
const runCorrelation = z.strictObject({ runRef });
const attemptCorrelation = z.strictObject({ runRef, attemptRef: z.uuidv4() });
const proposalCorrelation = z.strictObject({ runRef, proposalRef: z.uuidv4() });
const envelope = {
  schemaVersion: z.literal(AI_TELEMETRY_VERSION),
  occurredAt: z.string().length(24).pipe(z.iso.datetime({ precision: 3 })),
};
const attempt = {
  ...envelope,
  correlation: attemptCorrelation,
  modelIdentity: modelIdentity.optional(),
};
const fallback = {
  ...envelope,
  correlation: runCorrelation,
  modelIdentity: modelIdentity.optional(),
};

const telemetryEvent = z.discriminatedUnion("type", [
  z.strictObject({ ...attempt, type: z.literal("model_attempt_started") }),
  z.strictObject({ ...attempt, type: z.literal("model_attempt_completed"), durationMs: counter }),
  z.strictObject({
    ...attempt,
    type: z.literal("model_attempt_failed"),
    durationMs: counter,
    // Mirrors the runtime's attempt-ending codes (PR 364): provider_error maps to transport_error,
    // invalid_model_output to invalid_output and model_unavailable or live_models_disabled to unavailable.
    outcome: z.enum(["timeout", "cancelled", "transport_error", "invalid_output", "unavailable",
      "unknown_tool", "unsupported_capability", "invalid_configuration"]),
  }),
  z.strictObject({
    ...fallback,
    type: z.literal("model_fallback_considered"),
    outcome: z.enum(["eligible", "incompatible", "budget_denied", "unavailable", "already_committed"]),
  }),
  z.strictObject({ ...fallback, type: z.literal("model_fallback_selected") }),
  z.strictObject({
    ...attempt,
    type: z.literal("usage_recorded"),
    inputTokens: counter,
    outputTokens: counter,
    estimatedMicroUsd: counter,
  }),
  z.strictObject({
    ...envelope, correlation: proposalCorrelation,
    type: z.literal("tool_proposal_received"),
  }),
  z.strictObject({
    ...envelope, correlation: proposalCorrelation,
    type: z.literal("tool_operation_denied"),
    outcome: z.enum(["unknown_tool", "invalid_arguments", "not_authorized", "approval_required", "unavailable", "limit_reached"]),
  }),
  z.strictObject({
    ...envelope, correlation: proposalCorrelation,
    type: z.literal("approval_outcome_recorded"),
    outcome: z.enum(["approved", "rejected", "expired", "invalidated"]),
  }),
]);

export type AiTelemetryEvent = z.infer<typeof telemetryEvent>;

// Inspect descriptors before parsing so accessors and hidden keys cannot be
// evaluated or stripped by the JSON schema boundary.
function snapshotDataRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== "object") return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const snapshot: Record<string, unknown> = Object.create(null);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") return null;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !("value" in descriptor)) return null;
    snapshot[key] = descriptor.value;
  }
  return snapshot;
}

function readEventRecord(value: unknown): Record<string, unknown> | null {
  try {
    const input = snapshotDataRecord(value);
    if (!input) return null;
    const correlation = snapshotDataRecord(input.correlation);
    if (!correlation) return null;
    input.correlation = correlation;
    if (input.modelIdentity !== undefined) {
      const identity = snapshotDataRecord(input.modelIdentity);
      if (!identity) return null;
      input.modelIdentity = identity;
    }
    return input;
  } catch {
    return null;
  }
}


/**
 * Validate a server-assembled event. Only a trusted, reviewed catalog may
 * authorize a model identity. Request or provider input cannot supply it.
 */
export function validateAiTelemetryEvent(
  input: unknown,
  approvedIdentities: readonly ModelIdentity[] = [],
): AiTelemetryEvent | null {
  const record = readEventRecord(input);
  if (!record) return null;
  const validated = telemetryEvent.safeParse(record);
  if (!validated.success) return null;
  const event = validated.data;
  if ("modelIdentity" in event && event.modelIdentity) {
    const { provider, model } = event.modelIdentity;
    if (!approvedIdentities.some((identity) => identity.provider === provider && identity.model === model)) {
      return null;
    }
  }
  return event;
}

/** Serialize only the validated schema fields in their declared order. */
export function serializeAiTelemetryEvent(
  input: unknown,
  approvedIdentities: readonly ModelIdentity[] = [],
): string | null {
  const event = validateAiTelemetryEvent(input, approvedIdentities);
  return event ? JSON.stringify(event) : null;
}
