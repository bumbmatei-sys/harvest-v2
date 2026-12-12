import { afterEach, describe, expect, it } from "vitest";
import config from "../../next.config";

type Webpack = (config: Record<string, never>, context: object) => { resolve: { alias: Record<string, unknown> }; optimization: { splitChunks: Record<string, unknown> } };
const webpackOf = () => config("phase-production-build").webpack as unknown as Webpack;
const fake = () => ({ context: process.cwd(), resolve: { alias: {} }, optimization: { splitChunks: { chunks: "all", minChunks: 2 } }, plugins: [] }) as never;
const context = (isServer: boolean, nextRuntime?: string) => ({ webpack: {}, dev: false, isServer, nextRuntime });

afterEach(() => { delete process.env.HARVEST_WORKER_BUILD; });

describe("next.config webpack for the Cloudflare Worker", () => {
  it("keeps browser-only libraries out of server bundles only", () => {
    expect(webpackOf()(fake(), context(true, "nodejs")).resolve.alias["pdfjs-dist"]).toBe(false);
    expect(webpackOf()(fake(), context(false)).resolve.alias).not.toHaveProperty("pdfjs-dist");
  });
  it("shares server chunks without the per-entry request cap only in the Worker build", () => {
    expect(webpackOf()(fake(), context(true, "nodejs")).optimization.splitChunks).toEqual({ chunks: "all", minChunks: 2 });
    process.env.HARVEST_WORKER_BUILD = "1";
    expect(webpackOf()(fake(), context(true, "nodejs")).optimization.splitChunks)
      .toEqual({ chunks: "all", minChunks: 2, maxInitialRequests: Infinity, maxAsyncRequests: Infinity, minSize: 1000 });
    expect(webpackOf()(fake(), context(false)).optimization.splitChunks).toEqual({ chunks: "all", minChunks: 2 });
  });
});
