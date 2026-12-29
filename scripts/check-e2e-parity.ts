import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  DEFAULT_E2E_DIR,
  DEFAULT_TIMINGS_PATH,
  discoverE2ESpecs,
  loadShardTimings,
  planE2EShards,
} from "./e2e-shard-plan";

export interface ParityResult {
  ok: boolean;
  expectedCount: number;
  actualCount: number;
  missing: string[];
  duplicates: string[];
  extra: string[];
  emptyShards: number[];
}

export function checkShardParity(expectedSpecs: string[], shards: string[][]): ParityResult {
  const expectedSet = new Set(expectedSpecs);
  const seen = new Map<string, number>();
  const duplicates: string[] = [];
  const extra: string[] = [];
  const emptyShards: number[] = [];

  for (let i = 0; i < shards.length; i++) {
    const shard = shards[i]!;
    if (shard.length === 0 && expectedSpecs.length >= shards.length) {
      emptyShards.push(i + 1);
    }
    for (const spec of shard) {
      const count = (seen.get(spec) ?? 0) + 1;
      seen.set(spec, count);
      if (count === 2) {
        duplicates.push(spec);
      }
      if (!expectedSet.has(spec)) {
        extra.push(spec);
      }
    }
  }

  const missing = expectedSpecs.filter((spec) => !seen.has(spec));
  const ok =
    missing.length === 0 &&
    duplicates.length === 0 &&
    extra.length === 0 &&
    emptyShards.length === 0;

  return {
    ok,
    expectedCount: expectedSet.size,
    actualCount: seen.size,
    missing,
    duplicates,
    extra,
    emptyShards,
  };
}

function parseShardCount(argv: string[]): number {
  let shardCount = 12;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--shards=")) {
      shardCount = Number(arg.slice("--shards=".length));
    } else if (arg === "--shards" && argv[i + 1]) {
      shardCount = Number(argv[++i]);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`Invalid --shards value: ${shardCount}. Must be a positive integer.`);
  }
  return shardCount;
}

function runCli() {
  const shardCount = parseShardCount(process.argv.slice(2));
  const timingsFile = loadShardTimings(DEFAULT_TIMINGS_PATH);
  const { shardedSpecs, excludedAuditFiles } = discoverE2ESpecs(DEFAULT_E2E_DIR);
  const plan = planE2EShards(shardedSpecs, timingsFile.timings, shardCount, {
    defaultWeightMs: timingsFile.defaultWeightMs,
    excludedAuditFiles,
  });

  const result = checkShardParity(shardedSpecs, plan.shards);
  if (!result.ok) {
    console.error(`E2E shard parity FAILED for N=${shardCount}:`);
    if (result.missing.length > 0) console.error(`  Missing (${result.missing.length}): ${result.missing.join(", ")}`);
    if (result.duplicates.length > 0) console.error(`  Duplicates (${result.duplicates.length}): ${result.duplicates.join(", ")}`);
    if (result.extra.length > 0) console.error(`  Extra (${result.extra.length}): ${result.extra.join(", ")}`);
    if (result.emptyShards.length > 0) console.error(`  Empty shards: ${result.emptyShards.join(", ")}`);
    process.exit(1);
  }

  console.log(
    `E2E shard parity OK (N=${shardCount}, shardedSpecs=${result.actualCount}, excludedPhase0Audit=${excludedAuditFiles.length}, unknownWeighted=${plan.unknownFiles.length}, skew=${plan.skew.toFixed(3)}x)`,
  );
}

const isEntrypoint = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  runCli();
}
