import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export interface ShardTimingsFile {
  sourceRun: string;
  sourceRepository?: string;
  extractedAt?: string;
  defaultWeightMs: number;
  stats?: Record<string, number>;
  timings: Record<string, number>;
}

export interface ShardPlan {
  shards: string[][];
  totalsMs: number[];
  slowestMs: number;
  fastestMs: number;
  spreadMs: number;
  skew: number;
  totalMs: number;
  specCount: number;
  defaultWeightMs: number;
  unknownFiles: string[];
  excludedAuditFiles: string[];
}

export interface BalanceSummaryRow {
  shardCount: number;
  slowestMs: number;
  fastestMs: number;
  spreadMs: number;
  skew: number;
  maxFiles: number;
  minFiles: number;
}

export const DEFAULT_E2E_DIR = "tests/e2e";
export const DEFAULT_TIMINGS_PATH = "tests/e2e/shard-timings.json";
export const DEFAULT_FALLBACK_WEIGHT_MS = 29_000;

function compareCodeUnits(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Returns true only when a spec file contains a `@phase0-audit` tagged describe
 * block and has no test/describe registrations outside it. Any mixed file with
 * non-audit tests returns false so non-audit coverage is never dropped silently.
 */
export function isPhase0AuditOnly(source: string): boolean {
  const tagRegex = /\b\w+\.describe\s*\(\s*["'`][^"'`]*["'`]\s*,\s*\{\s*tag\s*:\s*(?:"@phase0-audit"|'@phase0-audit'|\[\s*["']@phase0-audit["']\s*\])\s*\}/g;
  const matches = [...source.matchAll(tagRegex)];
  if (matches.length !== 1) return false;

  const match = matches[0]!;
  const startIndex = match.index ?? 0;

  // Strip comments before checking for test registrations outside the tagged describe block.
  const withoutBlockComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
  const withoutComments = (text: string) =>
    withoutBlockComments(text).replace(/(^|[^:])\/\/.*$/gm, "$1");

  const before = withoutComments(source.slice(0, startIndex));
  if (/\b(?:test|audit)\s*(?:\.\s*(?:only|skip|fixme|fail))?\s*\(/.test(before)) {
    return false;
  }

  // Locate the closing paren of the tagged describe call by tracking brace/paren depth.
  let parenDepth = 0;
  let started = false;
  let endIndex = source.length;
  for (let i = startIndex; i < source.length; i++) {
    const ch = source[i];
    if (ch === "(") {
      parenDepth++;
      started = true;
    } else if (ch === ")") {
      parenDepth--;
      if (started && parenDepth === 0) {
        endIndex = i + 1;
        break;
      }
    }
  }

  const after = withoutComments(source.slice(endIndex));
  if (/\b(?:test|audit)\s*(?:\.\s*(?:only|skip|fixme|fail))?\s*\(/.test(after)) {
    return false;
  }
  if (/\b(?:test|audit)\s*\.\s*describe\s*\(/.test(after)) {
    return false;
  }

  return true;
}

export function loadShardTimings(timingsPath: string = DEFAULT_TIMINGS_PATH): ShardTimingsFile {
  const raw = JSON.parse(readFileSync(resolve(timingsPath), "utf8")) as Partial<ShardTimingsFile>;
  if (!raw || typeof raw !== "object" || typeof raw.timings !== "object" || raw.timings === null) {
    throw new Error(`Invalid shard timings file at ${timingsPath}`);
  }
  const defaultWeightMs =
    typeof raw.defaultWeightMs === "number" && Number.isFinite(raw.defaultWeightMs) && raw.defaultWeightMs > 0
      ? raw.defaultWeightMs
      : DEFAULT_FALLBACK_WEIGHT_MS;
  return {
    sourceRun: typeof raw.sourceRun === "string" ? raw.sourceRun : "unknown",
    sourceRepository: raw.sourceRepository,
    extractedAt: raw.extractedAt,
    defaultWeightMs,
    stats: raw.stats,
    timings: raw.timings,
  };
}

/**
 * Discovers all `*.spec.ts` files directly in `e2eDir` (matching Playwright's
 * repo layout) and separates `@phase0-audit`-only files from sharded specs.
 */
export function discoverE2ESpecs(
  e2eDir: string = DEFAULT_E2E_DIR,
  repoRoot: string = process.cwd(),
): { shardedSpecs: string[]; excludedAuditFiles: string[] } {
  const absDir = resolve(repoRoot, e2eDir);
  const entries = readdirSync(absDir, { withFileTypes: true });
  const specNames = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".spec.ts"))
    .map((entry) => entry.name)
    .sort(compareCodeUnits);

  const normalizedPrefix = e2eDir.replace(/\\/g, "/").replace(/\/+$/, "");
  const shardedSpecs: string[] = [];
  const excludedAuditFiles: string[] = [];

  for (const name of specNames) {
    const relPath = `${normalizedPrefix}/${name}`;
    const content = readFileSync(join(absDir, name), "utf8");
    if (isPhase0AuditOnly(content)) {
      excludedAuditFiles.push(relPath);
    } else {
      shardedSpecs.push(relPath);
    }
  }

  return { shardedSpecs, excludedAuditFiles };
}

/**
 * Deterministic Longest-Processing-Time-First (LPT) greedy bin packer.
 * Unknown/new/renamed specs receive `defaultWeightMs` so zero specs can disappear.
 */
export function planE2EShards(
  specs: string[],
  timings: Record<string, number>,
  shardCount: number,
  options: { defaultWeightMs?: number; excludedAuditFiles?: string[] } = {},
): ShardPlan {
  if (!Number.isInteger(shardCount) || shardCount < 1) {
    throw new Error(`Invalid shard count: ${shardCount}. Must be a positive integer.`);
  }

  const defaultWeightMs =
    typeof options.defaultWeightMs === "number" &&
    Number.isFinite(options.defaultWeightMs) &&
    options.defaultWeightMs > 0
      ? options.defaultWeightMs
      : DEFAULT_FALLBACK_WEIGHT_MS;

  const uniqueSpecs = [...new Set(specs)].sort(compareCodeUnits);
  const unknownFiles: string[] = [];

  const weighted = uniqueSpecs.map((file) => {
    const measured = timings[file];
    if (typeof measured === "number" && Number.isFinite(measured) && measured > 0) {
      return { file, weightMs: measured };
    }
    unknownFiles.push(file);
    return { file, weightMs: defaultWeightMs };
  });

  // LPT order: heaviest spec first; deterministic ASCII tie-breaker.
  weighted.sort((a, b) => b.weightMs - a.weightMs || compareCodeUnits(a.file, b.file));

  const shards: string[][] = Array.from({ length: shardCount }, () => []);
  const totalsMs: number[] = Array.from({ length: shardCount }, () => 0);

  for (const item of weighted) {
    let bestIndex = 0;
    let bestTotal = totalsMs[0]!;
    for (let i = 1; i < shardCount; i++) {
      if (totalsMs[i]! < bestTotal) {
        bestTotal = totalsMs[i]!;
        bestIndex = i;
      }
    }
    shards[bestIndex]!.push(item.file);
    totalsMs[bestIndex] = bestTotal + item.weightMs;
  }

  // Keep each shard's output deterministically sorted by path for readable CI logs.
  for (const shard of shards) {
    shard.sort(compareCodeUnits);
  }

  const slowestMs = totalsMs.length > 0 ? Math.max(...totalsMs) : 0;
  const fastestMs = totalsMs.length > 0 ? Math.min(...totalsMs) : 0;
  const totalMs = totalsMs.reduce((sum, val) => sum + val, 0);
  const spreadMs = slowestMs - fastestMs;
  const skew = fastestMs > 0 ? slowestMs / fastestMs : 1;

  return {
    shards,
    totalsMs,
    slowestMs,
    fastestMs,
    spreadMs,
    skew,
    totalMs,
    specCount: uniqueSpecs.length,
    defaultWeightMs,
    unknownFiles,
    excludedAuditFiles: options.excludedAuditFiles ?? [],
  };
}

export function formatBalanceTable(rows: BalanceSummaryRow[]): string {
  const fmtMin = (ms: number) => `${(ms / 60_000).toFixed(2)}m`;
  const lines = [
    "| Shards (N) | Slowest | Fastest | Spread | Skew | Files/shard (min–max) |",
    "| ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.shardCount} | ${fmtMin(r.slowestMs)} | ${fmtMin(r.fastestMs)} | ${fmtMin(r.spreadMs)} | ${r.skew.toFixed(3)}× | ${r.minFiles}–${r.maxFiles} |`,
    );
  }
  return lines.join("\n");
}

function parseCliArgs(argv: string[]) {
  let shardSpec: string | undefined;
  let shardsRaw: string | undefined;
  let mode: "shard" | "list" | "json" | "table" = "list";
  let timingsPath = DEFAULT_TIMINGS_PATH;
  let e2eDir = DEFAULT_E2E_DIR;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "list") {
      mode = "list";
    } else if (arg.startsWith("--shard=")) {
      shardSpec = arg.slice("--shard=".length);
      mode = "shard";
    } else if (arg === "--shard" && argv[i + 1]) {
      shardSpec = argv[++i];
      mode = "shard";
    } else if (arg.startsWith("--shards=")) {
      shardsRaw = arg.slice("--shards=".length);
    } else if (arg === "--shards" && argv[i + 1]) {
      shardsRaw = argv[++i];
    } else if (arg.startsWith("--mode=")) {
      const m = arg.slice("--mode=".length);
      if (m === "shard" || m === "list" || m === "json" || m === "table") {
        mode = m;
      } else {
        throw new Error(`Unknown --mode value: ${m}`);
      }
    } else if (arg.startsWith("--timings=")) {
      timingsPath = arg.slice("--timings=".length);
    } else if (arg.startsWith("--dir=")) {
      e2eDir = arg.slice("--dir=".length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { shardSpec, shardsRaw, mode, timingsPath, e2eDir };
}

function runCli() {
  const { shardSpec, shardsRaw, mode, timingsPath, e2eDir } = parseCliArgs(process.argv.slice(2));
  const timingsFile = loadShardTimings(timingsPath);
  const { shardedSpecs, excludedAuditFiles } = discoverE2ESpecs(e2eDir);

  if (mode === "shard") {
    const match = shardSpec?.match(/^(\d+)\/(\d+)$/);
    if (!match) {
      throw new Error(`Invalid --shard format "${shardSpec}". Expected i/N (1-indexed), e.g. --shard=1/12.`);
    }
    const index = Number(match[1]);
    const total = Number(match[2]);
    if (total < 1 || index < 1 || index > total) {
      throw new Error(`Shard index ${index} out of range for ${total} shards.`);
    }
    const plan = planE2EShards(shardedSpecs, timingsFile.timings, total, {
      defaultWeightMs: timingsFile.defaultWeightMs,
      excludedAuditFiles,
    });
    process.stdout.write(`${plan.shards[index - 1]!.join(" ")}\n`);
    return;
  }

  if (mode === "table") {
    const counts = (shardsRaw ?? "8,10,12,14,16")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
    const rows: BalanceSummaryRow[] = counts.map((n) => {
      const plan = planE2EShards(shardedSpecs, timingsFile.timings, n, {
        defaultWeightMs: timingsFile.defaultWeightMs,
        excludedAuditFiles,
      });
      const lengths = plan.shards.map((s) => s.length);
      return {
        shardCount: n,
        slowestMs: plan.slowestMs,
        fastestMs: plan.fastestMs,
        spreadMs: plan.spreadMs,
        skew: plan.skew,
        minFiles: Math.min(...lengths),
        maxFiles: Math.max(...lengths),
      };
    });
    process.stdout.write(`${formatBalanceTable(rows)}\n`);
    return;
  }

  const shardCount = Number(shardsRaw ?? "12");
  const plan = planE2EShards(shardedSpecs, timingsFile.timings, shardCount, {
    defaultWeightMs: timingsFile.defaultWeightMs,
    excludedAuditFiles,
  });

  if (mode === "json") {
    process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`);
    return;
  }

  process.stdout.write(
    `E2E LPT shard plan (N=${shardCount}, sourceRun=${timingsFile.sourceRun}, specs=${plan.specCount}, unknown=${plan.unknownFiles.length}, defaultWeightMs=${plan.defaultWeightMs}, excludedAudit=${plan.excludedAuditFiles.length})\n`,
  );
  for (let i = 0; i < plan.shards.length; i++) {
    const secs = (plan.totalsMs[i]! / 1000).toFixed(1);
    const mins = (plan.totalsMs[i]! / 60_000).toFixed(2);
    process.stdout.write(`  shard ${String(i + 1).padStart(2)}/${shardCount}: ${String(plan.shards[i]!.length).padStart(3)} files, ${secs.padStart(6)}s (${mins}m)\n`);
  }
  process.stdout.write(
    `  slowest=${(plan.slowestMs / 60_000).toFixed(2)}m fastest=${(plan.fastestMs / 60_000).toFixed(2)}m spread=${(plan.spreadMs / 60_000).toFixed(2)}m skew=${plan.skew.toFixed(3)}x\n`,
  );
}

const isEntrypoint = process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;
if (isEntrypoint) {
  runCli();
}
