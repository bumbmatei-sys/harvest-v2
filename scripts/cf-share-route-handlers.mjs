// Stores Next's app-route request handler once in the built OpenNext server handler.
//
// Every API route's entry carries its own copy of the same three functions from Next's app-route template (about 6 KB
// each). They differ only in the route's own path. This step (after cf-share-manifests.mjs, before cf-split-server.mjs)
// moves them into one factory that each route calls with its own `require`, route module and path.
//
// It fails the build unless every route entry has exactly the expected shape and the copies are identical once the path
// is taken out, and unless the shared functions use no name that the entry had and the factory does not.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const HANDLER = '.open-next/server-functions/default/handler.mjs';
const ROUTE_DIR = '.open-next/server-functions/default/.next/server/app';
const FACTORY = '__hvAppRoute';
const PAGE = '__hvPage';

const fail = (message) => {
  throw new Error(`cf-share-route-handlers: ${message}`);
};
const parse = (source) => ts.createSourceFile('handler.mjs', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);

/** Every module function that builds an app route, with the statements of its body. */
function routeEntries(source, file) {
  const entries = [];
  const visit = (node) => {
    if (ts.isNewExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'AppRouteRouteModule') {
      let owner = node.parent;
      while (owner && !ts.isArrowFunction(owner) && !ts.isFunctionExpression(owner)) owner = owner.parent;
      if (!owner || !ts.isBlock(owner.body)) fail('a route module is not built directly inside a module function');
      entries.push(owner);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return entries;
}

/** The parts of one entry: `exports; var <requires>; let v = new …; function z; function A; function B`. */
function read(source, file, entry) {
  const text = (node) => source.slice(node.getStart(file), node.end);
  // The handler is an ES module, so it is all strict already: an entry's own "use strict" changes nothing.
  const statements = entry.body.statements.filter((statement, index) =>
    !(index === 0 && ts.isExpressionStatement(statement) && ts.isStringLiteral(statement.expression) && statement.expression.text === 'use strict'));
  if (statements.length !== 6) fail(`a route entry has ${statements.length} statements, expected 6`);
  const [exported, requires, built, ...functions] = statements;
  const params = entry.parameters.map((parameter) => parameter.name.text);
  if (params.length !== 3) fail('a route entry does not take (module, exports, require)');
  if (!ts.isExpressionStatement(exported) || !ts.isVariableStatement(requires) || !ts.isVariableStatement(built) || !functions.every(ts.isFunctionDeclaration)) {
    fail(`a route entry has an unexpected statement: ${text(entry).slice(0, 200)}`);
  }
  const [moduleDeclaration, storage] = built.declarationList.declarations;
  if (built.declarationList.declarations.length !== 2 || !ts.isIdentifier(moduleDeclaration.name) || !ts.isObjectBindingPattern(storage.name)) {
    fail('a route entry does not declare its route module and storages as expected');
  }
  const routeModule = moduleDeclaration.name.text;
  const page = /page:("(?:[^"\\]|\\.)*\/route"),pathname:/.exec(text(moduleDeclaration))?.[1];
  if (!page) fail('a route entry has no page path');
  const code = functions.map(text).join('\n');
  const uses = code.split(page).length - 1;
  if (uses !== 1) fail(`the handler of ${page} names its path ${uses} times, expected once`);
  return {
    entry, params, routeModule, page,
    names: functions.map((declaration) => declaration.name.text),
    requires: text(requires),
    storage: text(storage),
    shared: code.replace(page, PAGE),
    from: functions[0].getStart(file),
    to: functions[functions.length - 1].end,
    built,
  };
}

/** Names the factory's functions use that neither the factory declares nor the handler's own top level or JavaScript provides. */
function unresolved(factory, topLevel) {
  const name = 'factory.js';
  const file = ts.createSourceFile(name, factory, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const host = {
    getSourceFile: (path) => (path === name ? file : undefined), writeFile: () => {}, getDefaultLibFileName: () => 'lib.d.ts',
    useCaseSensitiveFileNames: () => true, getCanonicalFileName: (path) => path, getCurrentDirectory: () => '/', getNewLine: () => '\n',
    fileExists: (path) => path === name, readFile: () => undefined,
  };
  const checker = ts.createProgram([name], { allowJs: true, noLib: true, noResolve: true }, host).getTypeChecker();
  const missing = new Set();
  const visit = (node) => {
    if (ts.isIdentifier(node)) {
      const { parent } = node;
      const isName = (ts.isPropertyAccessExpression(parent) && parent.name === node) || (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isBindingElement(parent) && parent.propertyName === node);
      const symbol = ts.isShorthandPropertyAssignment(parent) && parent.name === node
        ? checker.getShorthandAssignmentValueSymbol(parent) : checker.getSymbolAtLocation(node);
      if (!isName && !symbol?.declarations?.length && !(node.text in globalThis) && !topLevel.has(node.text) && node.text !== 'undefined') missing.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...missing];
}

export function shareRouteHandlers(source) {
  if (source.includes(FACTORY)) fail('the handler already has a shared route factory');
  const file = parse(source);
  const found = routeEntries(source, file).map((entry) => read(source, file, entry));
  if (found.length === 0) fail('no app route found');
  const [first] = found;
  for (const other of found) {
    for (const part of ['shared', 'requires', 'storage', 'routeModule']) {
      if (other[part] !== first[part]) fail(`the ${part} of ${other.page} differs from ${first.page}`);
    }
    if (other.params.join() !== first.params.join() || other.names.join() !== first.names.join()) fail(`the names of ${other.page} differ from ${first.page}`);
  }
  const [, , required] = first.params;
  const [patch, handler] = first.names;
  const factory = [
    `function ${FACTORY}(${required},${first.routeModule},${PAGE}){`,
    first.requires,
    `var ${first.storage.replace(/=\s*[\w$]+$/, `=${first.routeModule}`)};`,
    first.shared,
    `return{patch:${patch},handler:${handler}}}`,
  ].join('\n');
  const topLevel = new Set();
  for (const statement of file.statements) {
    if (ts.isVariableStatement(statement)) for (const declaration of statement.declarationList.declarations) topLevel.add(declaration.name.getText(file));
    else if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) topLevel.add(statement.name.text);
    else if (ts.isImportDeclaration(statement)) statement.getText(file).match(/[\w$]+/g)?.forEach((word) => topLevel.add(word));
  }
  const missing = unresolved(factory, topLevel);
  if (missing.length) fail(`the shared functions use names the factory does not have: ${missing.join(', ')}`);

  let out = '';
  let from = 0;
  for (const route of [...found].sort((a, b) => a.from - b.from)) {
    const call = `var{patch:${patch},handler:${handler}}=${FACTORY}(${route.params[2]},${route.routeModule},${route.page});`;
    out += source.slice(from, route.from) + call;
    from = route.to;
  }
  out += source.slice(from);
  // A function declaration is hoisted, so it is there whenever a route's entry runs.
  return { source: `${factory}\n${out}`, routes: found.length, shared: first.shared.length };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const before = readFileSync(HANDLER, 'utf8');
  const { source: after, routes, shared } = shareRouteHandlers(before);
  const files = readdirSync(ROUTE_DIR, { recursive: true }).filter((path) => /(^|\/)route\.js$/.test(path)).length;
  if (routes !== files) fail(`Next wrote ${files} route entries, ${routes} were found in the handler`);
  const diagnostics = parse(after).parseDiagnostics;
  if (diagnostics.length) fail('the rewritten handler does not parse');
  writeFileSync(HANDLER, after);
  console.log(
    `App routes: ${routes} now share one ${(shared / 1024).toFixed(1)} KB handler; ` +
      `handler ${(before.length / 1048576).toFixed(1)} -> ${(after.length / 1048576).toFixed(1)} MiB`,
  );
}
