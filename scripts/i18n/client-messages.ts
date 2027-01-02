// Which message namespaces the browser needs, per part of the app (Phase 8 speed, "send less code").
//
// The root layout used to hand the whole English catalogue (messages/en.json, ~550 kB) to the browser on every full page load. Now each part
// of the app gets only the namespaces its client components use: the root layout carries what the shell needs (root layout, the ministry
// layout, and the pages outside any scope), and each scope (a top-level section folder, see `scopeDirectories`) wraps its pages in
// <ScopedMessages scope="..."> with its own namespaces (src/i18n/scoped-messages.tsx).
//
// How a scope's namespaces are found: walk the import graph from the scope's route files (layout, page, loading, error, not-found, template,
// default). Server modules are walked through; from the first "use client" module on, every module reached is browser code. Every string
// literal in browser code whose first dotted segment is a namespace of messages/en.json counts (`useTranslations("Crm")`,
// `namespace="LinkInBio.banner"`, the literal types of a `namespace` prop). Over-counting only sends a little more; under-counting would show a
// raw key, so the walk refuses patterns it cannot read (see `inspectClientUsage`) and the unit test checks the committed map is current.
//
//   npx tsx scripts/i18n/client-messages.ts          rewrites src/i18n/client-namespaces.generated.ts
//   npx tsx scripts/i18n/client-messages.ts --check  fails when the committed file is out of date (also a unit test)
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(import.meta.url);
const root = resolve(dirname(here), "../..");
const src = join(root, "src");
const app = join(src, "app");
export const generatedFile = join(src, "i18n", "client-namespaces.generated.ts");

/** Route files Next renders as React (route.ts handlers and metadata files are not UI). */
const ROUTE_FILES = /^(layout|page|loading|error|not-found|template|default|forbidden|unauthorized)\.(tsx|ts|jsx|js)$/;
/** Client modules allowed to call useTranslations with a non-literal namespace: each declares the allowed namespaces as literal types in the same file. */
export const VARIABLE_NAMESPACE_FILES = new Set(["src/components/events/event-cover-picker.tsx", "src/components/events/month-calendar.tsx"]);
/**
 * The one browser module that may import messages/en.json: it reads only `Errors` and `NewsletterEmail`, so webpack keeps only those
 * (JSON tree shaking). It translates from its own copy, not from the provider, so its literals do not count toward any scope.
 */
export const BROWSER_CATALOGUE_FILES = new Set(["src/i18n/errors.ts"]);
/** The provider that adds a scope's messages to the root layout's: it reads the parent's messages to merge them. */
const PROVIDER_FILES = new Set(["src/i18n/messages-scope.tsx"]);
/**
 * Parts that load only when opened (Settings, the + menu's forms): their words are not in any page. Each part's words are written to
 * src/i18n/words/<name>.generated.json by scripts/generate-offline.ts and load with its code (src/i18n/with-words.tsx).
 */
export const DEFERRED: Record<string, string> = {
  settings: "src/components/settings/settings-dialog.tsx",
  "quick-create": "src/components/quick-create/quick-create-host.tsx",
};
const deferredFiles = new Set(Object.values(DEFERRED).map((file) => join(root, file)));
/** Folders that are not part of any scope (API handlers render no React). */
const SKIP_TOP = new Set(["api"]);

const toPosix = (path: string) => path.split(sep).join("/");
const rel = (path: string) => toPosix(relative(root, path));


type Source = { path: string; client: boolean; server: boolean; imports: string[]; literals: string[]; text: string };
const cache = new Map<string, Source>();

function directive(file: ts.SourceFile): { client: boolean; server: boolean } {
  let client = false, server = false;
  for (const statement of file.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    if (statement.expression.text === "use client") client = true;
    if (statement.expression.text === "use server") server = true;
  }
  return { client, server };
}

/** Every string literal, template-literal text and literal type in the file (comments and JSX text excluded). */
function stringLiterals(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) found.push(node.text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Module specifiers that load code at run time: type-only imports and exports are left out, dynamic import() and require() are kept. */
function runtimeImports(file: ts.SourceFile): string[] {
  const found: string[] = [];
  const typeOnly = (clause: ts.ImportClause | undefined) => {
    if (!clause) return false; // a bare `import "x"` runs x
    if (clause.isTypeOnly) return true;
    if (clause.name) return false;
    const bindings = clause.namedBindings;
    return Boolean(bindings && ts.isNamedImports(bindings) && bindings.elements.length && bindings.elements.every((element) => element.isTypeOnly));
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) { if (!typeOnly(node.importClause)) found.push(node.moduleSpecifier.text); return; }
    if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      const named = node.exportClause && ts.isNamedExports(node.exportClause) ? node.exportClause.elements : undefined;
      if (!node.isTypeOnly && !(named && named.length && named.every((element) => element.isTypeOnly))) found.push(node.moduleSpecifier.text);
      return;
    }
    if (ts.isCallExpression(node) && node.arguments.length && ts.isStringLiteralLike(node.arguments[0]) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) found.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function resolveImport(from: string, specifier: string): string | undefined {
  let base: string;
  if (specifier.startsWith("@/")) base = join(src, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else return undefined; // packages never read Harvest's catalogue
  const candidates = [base, ...[".tsx", ".ts", ".jsx", ".js", ".mjs"].map((ext) => base + ext), ...["index.tsx", "index.ts", "index.js"].map((name) => join(base, name))];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile() && /\.(tsx?|jsx?|mjs)$/.test(candidate));
}

function load(path: string): Source {
  const known = cache.get(path);
  if (known) return known;
  const text = readFileSync(path, "utf8");
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, false, /\.[jt]sx$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const imports = runtimeImports(file).map((specifier) => resolveImport(path, specifier)).filter((item): item is string => Boolean(item));
  const source = { path, ...directive(file), imports, literals: stringLiterals(file), text };
  cache.set(path, source);
  return source;
}

/** The browser modules reachable from these route files: client components and everything they import (server actions excluded). */
export function clientModules(entries: string[], skip: ReadonlySet<string> = deferredFiles): Set<string> {
  const client = new Set<string>(), serverSeen = new Set<string>();
  const visitClient = (path: string) => {
    if (client.has(path) || skip.has(path)) return;
    const source = load(path);
    if (source.server) return; // a "use server" module is only a reference in the browser
    client.add(path);
    for (const next of source.imports) visitClient(next);
  };
  const visitServer = (path: string) => {
    if (serverSeen.has(path)) return;
    serverSeen.add(path);
    const source = load(path);
    if (source.client) return visitClient(path);
    for (const next of source.imports) visitServer(next);
  };
  for (const entry of entries) visitServer(entry);
  return client;
}

export type Catalogue = Record<string, unknown>;
export function catalogue(): Catalogue {
  return JSON.parse(readFileSync(join(root, "messages", "en.json"), "utf8")) as Catalogue;
}

/** The longest dotted path of the catalogue that starts this literal ("Crm.tasks.title" -> "Crm.tasks.title"; "Crm.tasks." -> "Crm.tasks"). */
export function messagePath(literal: string, messages: Catalogue): string | undefined {
  const parts = literal.split(".");
  let node: unknown = messages, path: string[] = [];
  for (const part of parts) {
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part)) break;
    node = (node as Record<string, unknown>)[part];
    path = [...path, part];
  }
  return path.length ? path.join(".") : undefined;
}

/** Drop paths already covered by an ancestor in the list (or in `covered`), sorted. */
export function minimalPaths(paths: Iterable<string>, covered: Iterable<string> = []): string[] {
  const all = [...new Set(paths)].sort();
  const cover = [...covered];
  const isCovered = (path: string, by: string[]) => by.some((other) => other !== path && (path === other || path.startsWith(`${other}.`)));
  return all.filter((path) => !isCovered(path, all) && !cover.some((other) => path === other || path.startsWith(`${other}.`)));
}

/** The catalogue paths browser code in these modules can read: every literal that starts with a catalogue path. */
export function messagePathsOf(modules: Iterable<string>, messages = catalogue()): string[] {
  const found = new Set<string>();
  for (const path of modules) for (const literal of BROWSER_CATALOGUE_FILES.has(rel(path)) ? [] : load(path).literals) {
    if (!/^[A-Za-z]/.test(literal)) continue;
    const match = messagePath(literal, messages);
    if (match) found.add(match);
  }
  return minimalPaths(found);
}

export type UsageProblem = { file: string; rule: string };
/** Patterns the literal scan cannot see through: a whole-catalogue translator, raw messages, or a namespace from a variable outside the allowlist. */
export function inspectClientUsage(file: string, text: string): UsageProblem[] {
  const problems: UsageProblem[] = [];
  if (BROWSER_CATALOGUE_FILES.has(file) || PROVIDER_FILES.has(file)) return problems;
  if (/\buseTranslations\(\s*\)/.test(text)) problems.push({ file, rule: "useTranslations() without a namespace in browser code: pass a literal namespace" });
  if (/\buseMessages\(/.test(text)) problems.push({ file, rule: "useMessages() in browser code: the browser only has the namespaces its scope needs" });
  if (/\bcreateTranslator\(/.test(text)) problems.push({ file, rule: "createTranslator() in browser code: use useTranslations with a literal namespace" });
  if (/from\s+["'][^"']*i18n\/messages["']/.test(text) || (/messages\/en\.json/.test(text) && !BROWSER_CATALOGUE_FILES.has(file))) problems.push({ file, rule: "browser code imports the whole catalogue (@/i18n/messages or messages/en.json): use useTranslations" });
  const variable = /\buseTranslations\(\s*(?![\s"'`)])/.test(text);
  if (variable && !VARIABLE_NAMESPACE_FILES.has(file)) problems.push({ file, rule: "useTranslations(variable) in browser code: pass a literal namespace or add the file to VARIABLE_NAMESPACE_FILES with literal types" });
  return problems;
}

function routeFiles(directory: string, recursive: boolean): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) { if (recursive) found.push(...routeFiles(path, true)); }
    else if (ROUTE_FILES.test(entry.name)) found.push(path);
  }
  return found;
}

/**
 * Scope folders: each top-level folder under src/app (except api and workspaces), each folder under src/app/workspaces (except [tenantId]),
 * and each section folder under src/app/workspaces/[tenantId]. Their route files anywhere below them belong to the scope; every other route
 * file (the root layout and page, /workspaces, the ministry layout and its error page) is the root.
 */
export function scopeDirectories(): Map<string, string> {
  const scopes = new Map<string, string>();
  // A folder of route handlers only (no page or layout) renders no React: it needs no messages and no layout.
  const add = (directory: string) => { if (routeFiles(directory, true).length) scopes.set(toPosix(relative(app, directory)), directory); };
  for (const entry of readdirSync(app, { withFileTypes: true })) {
    if (!entry.isDirectory() || SKIP_TOP.has(entry.name)) continue;
    if (entry.name !== "workspaces") { add(join(app, entry.name)); continue; }
    for (const child of readdirSync(join(app, "workspaces"), { withFileTypes: true })) {
      if (!child.isDirectory()) continue;
      if (child.name !== "[tenantId]") { add(join(app, "workspaces", child.name)); continue; }
      for (const section of readdirSync(join(app, "workspaces", "[tenantId]"), { withFileTypes: true })) if (section.isDirectory()) add(join(app, "workspaces", "[tenantId]", section.name));
    }
  }
  return scopes;
}

/** Route files outside every scope: their client components render under the root layout's provider only. */
export function rootRouteFiles(): string[] {
  return [...routeFiles(app, false), ...routeFiles(join(app, "workspaces"), false), ...routeFiles(join(app, "workspaces", "[tenantId]"), false)];
}

export type ClientMessageMap = { root: string[]; scopes: Record<string, string[]>; deferred: Record<string, string[]>; problems: UsageProblem[] };
export function computeClientMessages(): ClientMessageMap {
  const messages = catalogue();
  const problems = new Map<string, UsageProblem>();
  const check = (modules: Set<string>) => {
    for (const path of modules) for (const problem of inspectClientUsage(rel(path), load(path).text)) problems.set(`${problem.file}:${problem.rule}`, problem);
    // A part whose words load with it must be loaded with import(): a plain import would draw it without them.
    for (const path of modules) for (const [name, file] of Object.entries(DEFERRED)) if (new RegExp(`^import (?!type )[^;]*/${file.split("/").pop()!.replace(".tsx", "")}["']`, "m").test(load(path).text))
      problems.set(`${rel(path)}:${name}`, { file: rel(path), rule: `plain import of ${file}: load it with import() and its words (src/i18n/with-words.tsx)` });
  };
  const rootModules = clientModules(rootRouteFiles());
  check(rootModules);
  const scopes: Record<string, string[]> = {};
  for (const [name, directory] of [...scopeDirectories()].sort(([a], [b]) => a.localeCompare(b))) {
    const modules = clientModules(routeFiles(directory, true));
    check(modules);
    scopes[name] = messagePathsOf(modules, messages);
  }
  const rootPaths = messagePathsOf(rootModules, messages);
  for (const name of Object.keys(scopes)) scopes[name] = minimalPaths(scopes[name], rootPaths);
  const deferred: Record<string, string[]> = {};
  for (const [name, file] of Object.entries(DEFERRED)) {
    const entry = join(root, file), modules = clientModules([entry], new Set([...deferredFiles].filter((other) => other !== entry)));
    check(modules);
    deferred[name] = minimalPaths(messagePathsOf(modules, messages), rootPaths);
  }
  return { root: rootPaths, scopes, deferred, problems: [...problems.values()] };
}

/** The layout every scope folder needs: it hands the scope's namespaces to the browser. */
export function scopeLayout(scope: string): string {
  return [
    'import { ScopedMessages } from "@/i18n/scoped-messages";',
    "",
    "// Generated by scripts/i18n/client-messages.ts: gives the browser only the message namespaces this part of the app uses.",
    `export default function MessagesLayout({ children }: { children: React.ReactNode }) {`,
    `  return <ScopedMessages scope=${JSON.stringify(scope)}>{children}</ScopedMessages>;`,
    "}",
    "",
  ].join("\n");
}

/**
 * Scope folders whose browser code reads messages the root layout does not give, and whose layout is missing or does not render
 * <ScopedMessages> with the folder's own scope. A scope that adds nothing needs no layout.
 */
export function layoutProblems(map: ClientMessageMap): { scope: string; file: string; missing: boolean }[] {
  const found: { scope: string; file: string; missing: boolean }[] = [];
  for (const [scope, directory] of scopeDirectories()) {
    if (!map.scopes[scope]?.length) continue;
    const file = join(directory, "layout.tsx");
    if (!existsSync(file)) { found.push({ scope, file, missing: true }); continue; }
    const text = readFileSync(file, "utf8");
    if (!text.includes(`<ScopedMessages scope=${JSON.stringify(scope)}>`)) found.push({ scope, file, missing: false });
  }
  return found;
}

export function render(map: ClientMessageMap): string {
  const lines = [
    "// Generated by scripts/i18n/client-messages.ts: do not edit. Run `npx tsx scripts/i18n/client-messages.ts` after changing which",
    "// namespaces browser code uses (the unit test fails when this file is out of date).",
    "// Catalogue paths (a namespace, or a part of one) the browser receives. `rootNamespaces`: what the root layout hands it on every full load;",
    "// `scopeNamespaces`: what each scope folder's layout adds (src/i18n/scoped-messages.tsx).",
    `export const rootNamespaces = ${JSON.stringify(map.root)} as const;`,
    "",
    "export const scopeNamespaces = {",
    ...Object.entries(map.scopes).map(([scope, list]) => `  ${JSON.stringify(scope)}: ${JSON.stringify(list)},`),
    "} as const satisfies Record<string, readonly string[]>;",
    "",
    "export type MessageScope = keyof typeof scopeNamespaces;",
    "",
    "/** What loads together with a part that is opened later (see DEFERRED in the script). */",
    "export const deferredNamespaces = {",
    ...Object.entries(map.deferred).map(([name, list]) => `  ${JSON.stringify(name)}: ${JSON.stringify(list)},`),
    "} as const satisfies Record<string, readonly string[]>;",
    "",
  ];
  return lines.join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === here) {
  const map = computeClientMessages();
  for (const { file, rule } of map.problems) console.error(`${file}: ${rule}`);
  if (map.problems.length) process.exit(1);
  const output = render(map);
  const layouts = layoutProblems(map);
  if (process.argv.includes("--check")) {
    for (const { file, missing } of layouts) console.error(`${rel(file)}: ${missing ? "missing" : "does not render <ScopedMessages> for its scope"}: run npx tsx scripts/i18n/client-messages.ts`);
    if (layouts.length) process.exit(1);
    const current = existsSync(generatedFile) ? readFileSync(generatedFile, "utf8") : "";
    if (current !== output) { console.error(`${rel(generatedFile)} is out of date: run npx tsx scripts/i18n/client-messages.ts`); process.exit(1); }
    console.log("Client message namespaces are current.");
  } else {
    for (const { scope, file, missing } of layouts) {
      if (!missing) { console.error(`${rel(file)}: add <ScopedMessages scope=${JSON.stringify(scope)}> around what this layout renders`); process.exitCode = 1; continue; }
      writeFileSync(file, scopeLayout(scope));
      console.log(`Wrote ${rel(file)}`);
    }
    writeFileSync(generatedFile, output);
    console.log(`Wrote ${rel(generatedFile)}: root ${map.root.length} namespaces, ${Object.keys(map.scopes).length} scopes.`);
  }
}
