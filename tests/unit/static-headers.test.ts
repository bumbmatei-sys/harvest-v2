import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Rule = { path: string; headers: string[] };
/** Cloudflare's `_headers` format: a path on its own line, then its headers indented; `#` starts a comment line. */
function readRules(text: string) {
  const rules: Rule[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s/.test(line)) rules.at(-1)!.headers.push(line.trim());
    else rules.push({ path: line.trim(), headers: [] });
  }
  return rules;
}
/** What the rules add for one path. `*` matches the rest of the path, slashes included. */
const headersFor = (rules: Rule[], path: string) => rules
  .filter((rule) => new RegExp(`^${rule.path.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`).test(path))
  .flatMap((rule) => rule.headers);

const rules = readRules(readFileSync("public/_headers", "utf8"));
const forever = "Cache-Control: public, max-age=31536000, immutable";

describe("static file headers on Cloudflare", () => {
  it("keeps build files, which get a new name when they change, for a year", () => {
    for (const path of ["/_next/static/chunks/app/layout-016c4a52f65b4843.js", "/_next/static/css/0a1b2c3d4e5f6071.css", "/_next/static/media/inter-latin-400.0a1b2c3d.woff2", "/_next/static/AbC123/_buildManifest.js"]) {
      expect(headersFor(rules, path), path).toEqual([forever]);
    }
  });

  it("adds nothing to pages, the API, the service worker or any file with a fixed name", () => {
    const fixed = (readdirSync("public", { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => `${entry.parentPath}/${entry.name}`.replace(/^public/, ""));
    expect(fixed).toContain("/sw.js");
    for (const path of ["/", "/sign-in", "/workspaces/a/home", "/api/health", "/manifest.webmanifest", "/_next/image", "/_next/data/x.json", "/offline/version.js", "/offline/app.js", ...fixed]) {
      expect(headersFor(rules, path), path).toEqual([]);
    }
  });
});
