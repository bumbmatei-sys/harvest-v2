// Stores each distinct client-module entry once in the built OpenNext server handler.
//
// Every page's client reference manifest lists the client modules of the whole app, so the same entries are repeated
// hundreds of times and a fresh Worker copy loads all of them. This step (after cf-patch-opennext.mjs, before
// cf-split-server.mjs) moves the entries into one shared table and lets each page's `clientModules` map refer to it.
//
// It fails the build when the code does not look as expected, and on every build evaluates every page's manifest
// before and after and requires them to be identical, key order included. OpenNext has no option for this: it
// shares whole manifest sections only, and these differ from page to page.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';

const HANDLER = '.open-next/server-functions/default/handler.mjs';
const MANIFEST_DIR = '.open-next/server-functions/default/.next/server/app';
const TABLE = '__hvClientModules';
const ENTRY_KEYS = 'id,name,chunks,async';

const fail = (message) => {
  throw new Error(`cf-share-manifests: ${message}`);
};

const parse = (source) => ts.createSourceFile('handler.mjs', source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);

/** The page name in `globalThis.__RSC_MANIFEST["/page"] = {...}`, or undefined for any other node. */
const manifestPage = (node) =>
  ts.isBinaryExpression(node) &&
  node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
  ts.isElementAccessExpression(node.left) &&
  ts.isStringLiteral(node.left.argumentExpression) &&
  ts.isPropertyAccessExpression(node.left.expression) &&
  node.left.expression.name.text === '__RSC_MANIFEST'
    ? node.left.argumentExpression.text
    : undefined;

/** Every manifest assignment, and every variable declaration by name. */
function scan(file) {
  const manifests = [];
  const declarations = new Map();
  const visit = (node) => {
    const page = manifestPage(node);
    if (page !== undefined) manifests.push({ page, object: node.right });
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const found = declarations.get(node.name.text);
      if (found) found.push(node.initializer);
      else declarations.set(node.name.text, [node.initializer]);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { manifests, declarations };
}

function helpers(source, file, declarations) {
  const text = (node) => source.slice(node.getStart(file), node.end);
  /** The one literal a shared variable stands for. */
  const declared = (name) => {
    const found = declarations.get(name) ?? [];
    if (found.length !== 1) fail(`expected one declaration of ${name}, found ${found.length}`);
    return found[0];
  };
  return { text, declared };
}

const isLiteral = (node) =>
  ts.isStringLiteral(node) ||
  ts.isNumericLiteral(node) ||
  node.kind === ts.SyntaxKind.TrueKeyword ||
  node.kind === ts.SyntaxKind.FalseKeyword ||
  (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken && ts.isNumericLiteral(node.operand));

/** The values directly inside an object or array literal. Fails on anything a manifest does not hold. */
function parts(node, text) {
  if (ts.isArrayLiteralExpression(node)) return [...node.elements];
  if (ts.isObjectLiteralExpression(node)) {
    return node.properties.map((property) => {
      if (!ts.isPropertyAssignment(property) || ts.isComputedPropertyName(property.name)) fail(`unexpected property: ${text(property).slice(0, 120)}`);
      return property.initializer;
    });
  }
  return fail(`unexpected value: ${text(node).slice(0, 120)}`);
}

/**
 * Every page's manifest as JSON (so key order counts), in the order the handler assigns them. The JavaScript engine
 * evaluates the handler's own source text, so this does not rely on how the sharing step reads that text.
 */
export function evaluateManifests(source) {
  const file = parse(source);
  const { manifests, declarations } = scan(file);
  const { text, declared } = helpers(source, file, declarations);
  const sandbox = vm.createContext({});
  const table = source.includes(`function ${TABLE}(`);
  if (table) {
    const own = file.statements.filter(
      (statement) =>
        (ts.isFunctionDeclaration(statement) && statement.name?.text.startsWith(TABLE)) ||
        (ts.isVariableStatement(statement) && statement.declarationList.declarations.some((d) => d.name.text?.startsWith(TABLE))),
    );
    vm.runInContext(own.map(text).join('\n'), sandbox);
  }
  // Define the shared variables a manifest refers to, the ones they refer to first.
  const defined = new Set();
  const define = (node) => {
    if (isLiteral(node)) return;
    if (table && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === TABLE) return;
    if (ts.isIdentifier(node)) {
      if (defined.has(node.text)) return;
      const value = declared(node.text);
      define(value);
      vm.runInContext(`var ${node.text}=${text(value)}`, sandbox);
      defined.add(node.text);
      return;
    }
    parts(node, text).forEach(define);
  };
  return manifests.map(({ page, object }) => {
    define(object);
    return [page, vm.runInContext(`JSON.stringify((${text(object)}))`, sandbox)];
  });
}

/** The source of a value with every shared variable written out, so that a table row stands on its own. */
function expand(node, context) {
  const { declared, text, seen } = context;
  if (isLiteral(node)) return text(node);
  if (ts.isIdentifier(node)) {
    let value = seen.get(node.text);
    if (value === undefined) {
      value = expand(declared(node.text), context);
      seen.set(node.text, value);
    }
    return value;
  }
  const values = parts(node, text).map((value) => expand(value, context));
  if (ts.isArrayLiteralExpression(node)) return `[${values.join(',')}]`;
  return `{${node.properties.map((property, i) => `${text(property.name)}:${values[i]}`).join(',')}}`;
}

/** Moves every `clientModules` entry into one table. Returns the new source and what was shared. */
export function shareClientModules(source) {
  if (source.includes(TABLE)) fail('the handler already has a shared table');
  const file = parse(source);
  const { manifests, declarations } = scan(file);
  if (manifests.length === 0) fail('no client reference manifest found');
  const { text, declared } = helpers(source, file, declarations);
  const context = { text, declared, seen: new Map() };

  const entries = new Map(); // `"key",{...}` source -> index in the table
  const maps = new Set();
  for (const { page, object } of manifests) {
    if (!ts.isObjectLiteralExpression(object)) fail(`the manifest of ${page} is not an object literal`);
    const property = object.properties.find((p) => ts.isPropertyAssignment(p) && p.name.text === 'clientModules');
    if (!property) fail(`the manifest of ${page} has no clientModules`);
    const value = property.initializer;
    const map = ts.isIdentifier(value) ? declared(value.text) : value;
    if (!ts.isObjectLiteralExpression(map)) fail(`clientModules of ${page} is not an object literal`);
    maps.add(map);
  }

  const edits = [];
  for (const map of maps) {
    const keys = new Set();
    const indexes = map.properties.map((property) => {
      if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.name)) fail(`unexpected client module: ${text(property).slice(0, 120)}`);
      const key = property.name.text;
      if (keys.has(key) || key === '__proto__') fail(`unexpected client module key: ${key}`);
      keys.add(key);
      const entry = property.initializer;
      if (!ts.isObjectLiteralExpression(entry) || entry.properties.map((p) => p.name?.text).join() !== ENTRY_KEYS) {
        fail(`unexpected shape of client module ${key}: ${text(entry).slice(0, 120)}`);
      }
      const row = `${text(property.name)},${expand(entry, context)}`;
      let index = entries.get(row);
      if (index === undefined) entries.set(row, (index = entries.size));
      return index;
    });
    edits.push({ start: map.getStart(file), end: map.end, code: `${TABLE}([${indexes.join(',')}])` });
  }

  edits.sort((a, b) => a.start - b.start);
  let out = '';
  let from = 0;
  for (const edit of edits) {
    out += source.slice(from, edit.start) + edit.code;
    from = edit.end;
  }
  out += source.slice(from);

  // Function declarations are hoisted, so the manifests can call this wherever they are. The entries are frozen, as
  // Next's own manifest loader freezes what it reads: they are now shared between pages, so a write must not pass.
  // Each call returns a new map object.
  const table = [
    `var ${TABLE}Rows;`,
    `function ${TABLE}Build(){var f=Object.freeze;return[${[...entries.keys()].map((row) => `[${row}]`).join(',')}].map(function(r){f(r[1].chunks);f(r[1]);return r})}`,
    `function ${TABLE}(indexes){var rows=${TABLE}Rows||(${TABLE}Rows=${TABLE}Build()),map={};for(var i=0;i<indexes.length;i++){var r=rows[indexes[i]];map[r[0]]=r[1]}return map}`,
  ].join('\n');

  return { source: `${table}\n${out}`, pages: manifests.length, maps: maps.size, entries: entries.size };
}

/** Throws unless both sources give every page the same manifest. */
export function assertSameManifests(before, after) {
  const expected = evaluateManifests(before);
  const actual = evaluateManifests(after);
  if (expected.length !== actual.length) fail(`${expected.length} manifests before, ${actual.length} after`);
  for (let i = 0; i < expected.length; i++) {
    const [page, manifest] = expected[i];
    if (actual[i][0] !== page || actual[i][1] !== manifest) fail(`the manifest of ${page} changed`);
  }
  return expected.length;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const before = readFileSync(HANDLER, 'utf8');
  const { source: after, pages, maps, entries } = shareClientModules(before);
  // One manifest for each file Next wrote: fewer means the handler holds some in a form this step does not see.
  const files = readdirSync(MANIFEST_DIR, { recursive: true }).filter((path) => path.endsWith('_client-reference-manifest.js')).length;
  if (pages !== files) fail(`Next wrote ${files} client reference manifests, ${pages} were found in the handler`);
  const checked = assertSameManifests(before, after);
  writeFileSync(HANDLER, after);
  console.log(
    `Client-module maps: ${maps} maps of ${pages} manifests now share ${entries} entries; ` +
      `${checked} manifests identical to the originals; handler ${(before.length / 1048576).toFixed(1)} -> ${(after.length / 1048576).toFixed(1)} MiB`,
  );
}
