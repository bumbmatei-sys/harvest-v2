// `npm run build`: the production build, on a memory limit where the machine is small. On its own `next build` lets webpack grow to whatever Node's
// limit allows (8.6 GB with an 8 GB limit), so an 8 GB machine kills it. Measured 25 Dec 2026 (docs/performance/2026-12-25-build-memory.md):
// 4 GB was enough for webpack then, but not for the type check inside `next build`. So on the hosted machines both change together: a limit, and no
// second type check, because the `typecheck` job runs the same `tsc` on every head. A build on your own computer keeps both as they are.
// 26 Dec 2026: the app outgrew 4 GB on GitHub. Its public runners have 16 GB, so they get 6 GB; preview builds have 8 GB and stay at 4.
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

export const HOSTED_BUILD_HEAP_MB = 4096;
export const GITHUB_BUILD_HEAP_MB = 6144;

/** The build's environment: preview builds (VERCEL=1) and GitHub Actions get their limit. It comes last, and Node uses the last one it reads. */
export function buildEnv(env) {
  if (env.VERCEL !== "1" && env.GITHUB_ACTIONS !== "true") return env;
  return { ...env, HARVEST_SKIP_BUILD_TYPE_CHECK: "1", NODE_OPTIONS: `${env.NODE_OPTIONS ?? ""} --max-old-space-size=${env.VERCEL === "1" ? HOSTED_BUILD_HEAP_MB : GITHUB_BUILD_HEAP_MB}`.trim() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack", ...process.argv.slice(2)], { stdio: "inherit", env: buildEnv(process.env) });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
  child.once("error", (error) => { console.error(error); process.exit(1); });
  // A build killed for memory ends by a signal and has no code.
  child.once("exit", (code, signal) => { if (signal) console.error(`next build ended by ${signal}`); process.exit(code ?? 1); });
}
