import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import { qaDatabaseAllowed } from "./src/server/qa-database-allowlist";
import { isQaPreviewEnvironment, qaSignInMode } from "./src/server/qa-sign-in-gate";

const withNextIntl = createNextIntlPlugin();
// Phase 8 speed measurement (scripts/perf/analyze-bundles.mjs): HARVEST_ANALYZE=json or =static writes a webpack-bundle-analyzer report of the
// browser bundle to .next/analyze/client.json or client.html. Browser code only: analyzing the ~750 server routes too ran a 16 GB machine out of
// memory. Off by default; normal, CI and Cloudflare builds never set it.
const analyzeMode = process.env.HARVEST_ANALYZE === "json" || process.env.HARVEST_ANALYZE === "static" ? process.env.HARVEST_ANALYZE : undefined;
// Loaded only in the browser (dynamic import inside an effect); scripts/cf-check-startup.mjs checks they stay out of the Worker.
// next/web-vitals (the Web Vitals reporter, src/components/web-vitals-reporter.tsx) calls a bare global addEventListener, which makes Wrangler
// treat the split server handler as a service worker (scripts/cf-split-server.mjs fails); its hook only runs in the browser.
const browserOnlyPackages = ["pdfjs-dist", "next/web-vitals", "maplibre-gl", "pmtiles", "@protomaps/basemaps"];
const otpModule = "@/server/auth-otp-hooks";
const previewOtpModule = "./src/server/auth-otp-hooks-preview.ts";

/** Every fixed folder name under src/app (no [params], (groups) or @slots): the only words a Web Vitals route may contain (src/lib/web-vitals.ts). */
function routeSegments(): string {
  const found = new Set<string>();
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      if (/^[a-z0-9][a-z0-9-]{0,39}$/.test(entry.name)) found.add(entry.name);
      walk(resolve(dir, entry.name));
    }
  };
  try { walk(resolve("src/app")); } catch { return ""; } // no source tree (a deployed runtime re-reading the config): every word reads [other]
  return [...found].sort().join(",");
}

function appVersionFor(env: NodeJS.ProcessEnv) {
  const value = env.HARVEST_APP_VERSION ?? env.GITHUB_SHA?.slice(0, 12) ?? "dev";
  return /^[A-Za-z0-9._-]{1,40}$/.test(value) ? value : "dev";
}

export default function config(phase: string): NextConfig {
  const development = phase === PHASE_DEVELOPMENT_SERVER;
  const aliasQaOtp = isQaPreviewEnvironment(process.env) || (development && qaSignInMode(process.env) === "local");
  const localE2eBuild = process.env.E2E_SERVER === "production" && process.env.NODE_ENV === "test" &&
    process.env.HARVEST_ENV === "test" && process.env.VERCEL_ENV === undefined && process.env.VERCEL_TARGET_ENV === undefined &&
    qaDatabaseAllowed(process.env.DATABASE_URL, "local");
  const aliasE2eMailer = (development || localE2eBuild) && process.env.HARVEST_E2E_MOCK_EMAIL === "1";
  return withNextIntl({
    // The build the Web Vitals reports name (src/server/web-vitals.ts): HARVEST_APP_VERSION, else the commit GitHub Actions builds, else "dev".
    env: { NEXT_PUBLIC_HARVEST_APP_VERSION: appVersionFor(process.env), NEXT_PUBLIC_HARVEST_ROUTE_SEGMENTS: routeSegments() },
    ...(localE2eBuild ? { distDir: ".next/e2e" } : {}),
    poweredByHeader: false,
    outputFileTracingIncludes: {
      "/api/workspaces/[tenantId]/giving/gifts/[entryId]/receipt": ["./src/server/fonts/**/*"],
      "/api/workspaces/[tenantId]/giving/donors/[contactId]/statements/[year]": ["./src/server/fonts/**/*"],
    },
    // Resolve after proxy so the legacy /l redirect never runs on the internal destination.
    async rewrites() {
      return { beforeFiles: [
        { source: "/@:handle([a-z0-9-]+)/:rest*", destination: "/l/:handle/:rest*" },
        { source: "/creators/:tenantId([a-fA-F0-9-]{36})", destination: "/creator-address/:tenantId" },
      ], afterFiles: [], fallback: [] };
    },
    // Phase 8 speed: kit components import primitives from the all-in-one "radix-ui" package. Webpack kept every primitive it re-exports
    // (navigation menu, toast, one-time password field and more, about 99 kB unpacked) on 35 ministry pages; this rewrites each import to the
    // single @radix-ui/react-* package it names. Same components, less code.
    // Above the largest cap in src/lib/request-caps.ts: past this the server would cut a body short before the proxy counts it.
    experimental: { optimizePackageImports: ["radix-ui"], proxyClientMaxBodySize: "13mb" },
    devIndicators: false,
    // The type check inside the build needs more memory than webpack and is a duplicate on the hosted machines: the required GitHub Actions
    // `typecheck` job runs the same tsc on every PR head. scripts/next-build.mjs skips it there (preview builds and Actions) and nowhere else.
    // The browser shards also have a separate required typecheck job for the same source.
    typescript: { ignoreBuildErrors: process.env.HARVEST_SKIP_BUILD_TYPE_CHECK === "1" || localE2eBuild },
    turbopack: { resolveAlias: {
      ...(aliasQaOtp ? { [otpModule]: previewOtpModule } : {}),
      ...(aliasE2eMailer ? { resend: "./tests/e2e/resend-mock.ts" } : {}),
    } },
    webpack(config, { webpack, dev, isServer, nextRuntime }) {
      // Browser-only libraries: client components load them in effects (never while rendering on the server), so the
      // server bundles get an empty module instead of a chunk that only adds to the Worker's size.
      if (isServer) config.resolve.alias = { ...config.resolve.alias, ...Object.fromEntries(browserOnlyPackages.map((name) => [name, false])) };
      // Cloudflare Worker build only (scripts/cf-build.sh): with webpack's default limit of 30 chunks per entry and 20 kB
      // minimum chunk size, Next's server chunking left modules shared by many routes copied into each of ~750 route
      // files (about 9 MB raw). Sharing them took the Worker from ~8.9 MB to ~7 MB compressed. Chunking does not change
      // behaviour.
      if (process.env.HARVEST_WORKER_BUILD === "1" && isServer && !dev && nextRuntime === "nodejs" && config.optimization?.splitChunks) {
        config.optimization.splitChunks = { ...config.optimization.splitChunks, maxInitialRequests: Infinity, maxAsyncRequests: Infinity, minSize: 1000 };
      }
      // Only the dedicated local E2E build includes the fake mailer among optimized builds.
      if (aliasE2eMailer) config.resolve.alias.resend = resolve("tests/e2e/resend-mock.ts");
      if (aliasQaOtp) {
        // Replace the request before the tsconfig paths plugin can resolve the default implementation.
        config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^@\/server\/auth-otp-hooks$/, resolve(previewOtpModule)));
      }
      if (analyzeMode && !isServer && !dev) {
        const { BundleAnalyzerPlugin } = createRequire(resolve("package.json"))("webpack-bundle-analyzer") as
          { BundleAnalyzerPlugin: new (options: Record<string, unknown>) => { apply(compiler: unknown): void } };
        config.plugins.push(new BundleAnalyzerPlugin({ analyzerMode: analyzeMode, openAnalyzer: false, logLevel: "warn",
          reportFilename: `./analyze/client.${analyzeMode === "json" ? "json" : "html"}` }));
      }
      return config;
    },
  });
}
