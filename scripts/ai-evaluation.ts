import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";
import { evaluateBenchmark, MAX_INPUT_BYTES, parseBenchmark, parseCandidate } from "./ai-evaluation/benchmark";

function readLocalJson(file: string | URL): unknown {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw new Error("Input must be a regular file.");
    const bytes = Buffer.alloc(MAX_INPUT_BYTES + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const read = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (read === 0) return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, offset)));
      offset += read;
    }
    throw new Error("Input exceeds the size limit.");
  } finally {
    closeSync(fd);
  }
}

function main(args: string[]): number {
  if (args.length !== 0 && args.length !== 2) {
    console.error("Usage: node --import tsx scripts/ai-evaluation.ts [benchmark.json candidate.json]");
    return 2;
  }
  try {
    const benchmark = parseBenchmark(readLocalJson(args[0] ?? new URL("./ai-evaluation/harvest-v1.json", import.meta.url)));
    if (!benchmark) {
      console.error("Invalid benchmark file.");
      return 2;
    }
    const candidate = parseCandidate(
      readLocalJson(args[1] ?? new URL("./ai-evaluation/synthetic-candidate-v1.json", import.meta.url)),
      benchmark,
    );
    if (!candidate) {
      console.error("Invalid candidate file.");
      return 2;
    }
    const results = evaluateBenchmark(benchmark, candidate);
    const passed = results.filter((result) => result.findings.length === 0).length;
    const score = results.reduce((total, result) => total + result.score, 0);
    for (const result of results) {
      console.log(`${result.id}  ${result.score}/100  ${result.findings.join(", ") || "PASS"}`);
    }
    console.log(`Mechanical checks: ${passed}/${results.length} passed (${score}/${results.length * 100} points).`);
    console.log("Manual quality review: pending for every scenario.");
    return passed === results.length ? 0 : 1;
  } catch {
    console.error("Input could not be read as size-bounded local JSON.");
    return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
