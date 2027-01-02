import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { build, type PluginBuild } from "esbuild";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../src/components/ui/card";
import { Button } from "../src/components/ui/button";
import { Illustration } from "../src/components/illustration/illustration";
import { themeStyles } from "../src/lib/theme-registry";
import { themeBootstrap } from "../src/lib/theme";
import messages from "../messages/en.json";
import { deferredNamespaces } from "../src/i18n/client-namespaces.generated";
import { pickMessages } from "../src/i18n/pick-messages";

// Generated from the same shadcn primitives, catalogue and semantic tokens as the app.
// This file is public and contains no session, user or tenant data.
const t = messages.Pwa;
const content = renderToStaticMarkup(h("html", { lang: "en", "data-phone-curve": "" },
  h("head", null, h("meta", { charSet: "utf-8" }), h("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }),
    h("title", null, t.title), h("link", { rel: "stylesheet", href: "/offline.css" }),
    h("script", { dangerouslySetInnerHTML: { __html: themeBootstrap() } })),
  h("body", null, h("div", { id: "offline-root" }, h("main", { className: "flex min-h-dvh items-center justify-center p-6" },
    h(Card, { className: "w-full max-w-sm" },
      h(CardHeader, null, h(Illustration, { name: "offline", className: "mb-2" }), h(CardTitle, null, h("h1", { className: "text-2xl" }, t.heading)), h(CardDescription, null, t.description)),
      h(CardContent, null, h(Button, { asChild: true }, h("a", { href: "/workspaces" }, t.retry)))))),
    // The saved files and their reader, drawn over the card above once it loads; without it the card stays.
    h("script", { type: "module", src: "/offline/app.js" }))));
// The words of the parts that load when opened (src/i18n/with-words.tsx). Built, never committed.
await mkdir("src/i18n/words", { recursive: true });
for (const [name, paths] of Object.entries(deferredNamespaces)) await writeFile(`src/i18n/words/${name}.generated.json`, JSON.stringify(pickMessages(messages, paths)));
// The offline screen's script and the PDF worker it starts: built here, never committed (public/offline/ is ignored).
await mkdir("public/offline", { recursive: true });
const words = { name: "offline-words", setup(bundle: PluginBuild) {
  bundle.onLoad({ filter: /messages[\\/]en\.json$/ }, () => ({ loader: "json", contents: JSON.stringify({ Pwa: messages.Pwa, FileViewer: messages.FileViewer, Library: messages.Library }) }));
} };
await build({ plugins: [words], entryPoints: ["src/offline/app.tsx"], outfile: "public/offline/app.js", bundle: true, format: "esm", platform: "browser", minify: true, jsx: "automatic",
  tsconfig: "tsconfig.json", define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" }, logLevel: "warning", legalComments: "none" });
await copyFile("node_modules/pdfjs-dist/build/pdf.worker.min.mjs", "public/offline/pdf.worker.min.mjs");
const source = await readFile("src/app/globals.css", "utf8");
const css = await postcss([tailwind()]).process(`${source}\n${themeStyles}`, { from: resolve("src/app/globals.css") });
await writeFile("public/offline.html", `<!doctype html>\n${content}\n`);
await writeFile("public/offline.css", css.css);
// The worker reads this with importScripts, which the browser checks on every update: a changed offline screen is fetched again.
const hash = createHash("sha256");
for (const path of ["public/offline.html", "public/offline.css", "public/offline/app.js", "public/offline/pdf.worker.min.mjs"]) hash.update(await readFile(path));
await writeFile("public/offline/version.js", `self.OFFLINE_VERSION = "${hash.digest("hex").slice(0, 16)}";\n`);
console.log("Generated public offline fallback from English messages and theme tokens.");
