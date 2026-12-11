import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export function launchApiInventory() {
  const root = "src/app";
  return readdirSync(join(root, "api"), { recursive: true, encoding: "utf8" })
    .filter((name) => /(?:^|\/)route\.[cm]?[jt]sx?$/.test(name))
    .map((name) => {
      const file = join(root, "api", name);
      const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
      const exported = new Set<string>();
      for (const statement of source.statements) {
        if (ts.isExportDeclaration(statement)) {
          if (!statement.exportClause) throw new Error(`List the HTTP method exports explicitly in ${file}`);
          if (ts.isNamedExports(statement.exportClause)) {
            for (const element of statement.exportClause.elements) exported.add(element.name.text);
          }
        }
        if (!ts.canHaveModifiers(statement) || !ts.getModifiers(statement)?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)) continue;
        if (ts.isFunctionDeclaration(statement) && statement.name) exported.add(statement.name.text);
        if (ts.isVariableStatement(statement)) {
          for (const { name } of statement.declarationList.declarations) {
            if (ts.isIdentifier(name)) exported.add(name.text);
          }
        }
      }
      const path = "/api" + (name.includes("/") ? "/" + name.slice(0, name.lastIndexOf("/")) : "");
      const http = [...methods].filter((method) => exported.has(method));
      if (!http.length) throw new Error(`No HTTP methods found in ${file}`);
      return { path, http };
    }).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
