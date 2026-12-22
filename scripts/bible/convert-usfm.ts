/** Usage: npx tsx scripts/bible/convert-usfm.ts <unzipped-usfm-folder> <out.json.gz>. Prints the SHA-256 the manifest records. */
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { usfmToBundle } from "./usfm";

const [folder, out] = process.argv.slice(2);
if (!folder || !out?.endsWith(".json.gz")) throw new Error("Usage: npx tsx scripts/bible/convert-usfm.ts <unzipped-usfm-folder> <out.json.gz>");
const names = (await readdir(folder)).filter((name) => name.endsWith(".usfm")).sort();
const json = Buffer.from(JSON.stringify(usfmToBundle(await Promise.all(names.map((name) => readFile(join(folder, name), "utf8"))))));
await writeFile(out, gzipSync(json, { level: 9 }));
console.log(createHash("sha256").update(json).digest("hex"));
