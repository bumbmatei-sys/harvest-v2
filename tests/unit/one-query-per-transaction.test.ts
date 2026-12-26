import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

// A transaction holds one database connection. Two queries started on it together only warn today and fail in the next major version of the
// driver, so no Promise.all may use the same `tx` (one that its own callbacks did not open).
const sources = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
  const path = join(directory, entry.name);
  return entry.isDirectory() ? sources(path) : /\.tsx?$/.test(entry.name) ? [path] : [];
});

/** How often `node` uses a transaction from around it. */
function outerUses(node: ts.Node): number {
  if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && node.parameters.some((parameter) => parameter.name.getText() === "tx")) return 0;
  const own = ts.isIdentifier(node) && node.text === "tx" ? 1 : 0;
  let inner = 0;
  // The syntax tree's own children: `getChildren()` also builds every comma and bracket, which costs far more.
  ts.forEachChild(node, (child) => { inner += outerUses(child); });
  return own + inner;
}

function together(file: string, text: string) {
  // Only a `Promise.all` call that uses `tx` can be found, so a file without both is not parsed.
  if (!text.includes("Promise.all") || !/\btx\b/.test(text)) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true), found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.expression.getText() === "Promise.all" && node.arguments[0]) {
      const list = node.arguments[0];
      const shared = ts.isArrayLiteralExpression(list) ? list.elements.filter((element) => outerUses(element) > 0).length > 1
        : /\.map\(/.test(list.getText()) && outerUses(list) > 0;
      if (shared) found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

it("finds two queries started together on one transaction", () => {
  expect(together("a.ts", "async (tx) => Promise.all([tx.select(), tx.select()])")).toHaveLength(1);
  expect(together("a.ts", "async (tx) => Promise.all(rows.map((row) => read(tx, row)))")).toHaveLength(1);
  expect(together("a.ts", "Promise.all([withUser(db, id, (tx) => tx.select()), withUser(db, id, (tx) => tx.select())])")).toEqual([]);
});

it("nothing in the app does that", () => {
  expect(sources("src").flatMap((file) => together(file, readFileSync(file, "utf8")))).toEqual([]);
});
