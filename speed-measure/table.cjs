// node speed-measure/table.cjs <before normal> <before slow> [<after normal> <after slow>]   times in seconds, second visit
const fs = require("fs"), load = (f) => f ? JSON.parse(fs.readFileSync(f)) : []; const [n, s, n2, s2] = process.argv.slice(2).map(load);
const g = (a, k, r = "second") => (a ?? []).find((x) => x.name === k && x.round === r) ?? {}, sec = (v) => v == null ? "-" : (v / 1000).toFixed(2);
for (const k of [...new Set(s.map((x) => x.name))].sort((a, b) => (g(s, b).content ?? 0) - (g(s, a).content ?? 0))) { const b = g(s, k);
  console.log(k.padEnd(36), "normal", sec(g(n, k).content), n2 ? "-> " + sec(g(n2, k).content) : "", "| slow", sec(b.content), s2 ? "-> " + sec(g(s2, k).content) : "", "first", sec(g(s, k, "first").content), "| sign", sec(b.sign), "page changes", sec(Math.min(...[b.skel, b.url, b.content].filter(Boolean))), "| server", b.srv, "questions", b.q, "| blocked", b.tbt, s2 ? "-> " + g(s2, k).tbt : "", "| first script KB", g(s, k, "first").jsKB); }
