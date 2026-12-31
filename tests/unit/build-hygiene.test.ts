import { describe, expect, it } from "vitest";
import { debugProblems, deliveryProblems, sourceMapProblems } from "../../scripts/check-build-hygiene.mjs";
import { inspectStaffBoundary } from "../../scripts/source-guards";

const staff = { source: "/repo/src/components/platform/staff-team.tsx", id: 71, chunks: ["static/chunks/a.js"] };
const ordinary = { source: "/repo/src/components/home.tsx", id: 12, chunks: ["static/chunks/b.js"] };
const built: Record<string, string> = { "static/chunks/a.js": "x.push({71:function(e){}})", "static/chunks/b.js": "x.push({12:e=>{},711:function(){}})" };
const read = (chunk: string) => built[chunk] ?? "";

describe("source maps", () => {
  it("refuses a map file and a pointer to one", () => {
    expect(sourceMapProblems("public/a.js.map", "")).toHaveLength(1);
    expect(sourceMapProblems(".next/static/a.js", "1;\n//# sourceMappingURL=a.js.map")).toHaveLength(1);
    expect(sourceMapProblems(".next/static/a.js", "1;")).toEqual([]);
  });
});

describe("debug output", () => {
  it("refuses console output and debugger that are not a library's own", () => {
    expect(debugProblems("a.js", 'console.log("person",p)')).toHaveLength(1);
    expect(debugProblems("a.js", "a();console.debug(x);debugger;")).toHaveLength(2);
  });
  it("keeps error reporting and the listed library calls", () => {
    expect(debugProblems("a.js", 'console.error("failed");console.warn(e);console.log("tiles generated:",n)')).toEqual([]);
  });
});

describe("what ordinary pages download", () => {
  it("passes while staff code is only on staff pages", () => {
    expect(deliveryProblems([{ route: "/platform/team", modules: [staff] }, { route: "/home", modules: [ordinary] }], read)).toEqual([]);
  });
  it("refuses an ordinary page that downloads a file holding staff code", () => {
    const leak = { route: "/home", modules: [{ ...ordinary, chunks: ["static/chunks/b.js", "static/chunks/a.js"] }] };
    expect(deliveryProblems([{ route: "/platform/team", modules: [staff] }, leak], read)).toEqual([expect.stringContaining("/home: downloads staff-only code")]);
  });
  it("refuses development screens, and says when it can no longer find the staff code", () => {
    expect(deliveryProblems([{ route: "/dev/ui", modules: [{ ...ordinary, source: "/repo/src/components/dev/ui-showcase.tsx" }] }], read)).toHaveLength(1);
    expect(deliveryProblems([{ route: "/platform", modules: [{ ...staff, id: 999 }] }], read)).toEqual([expect.stringContaining("no longer reads this build")]);
  });
});

describe("staff screens in the source", () => {
  const leak = (file: string, specifier: string) => inspectStaffBoundary(file, `import { X } from "${specifier}";`);
  it("refuses an ordinary file that imports a staff screen, however it names it", () => {
    expect(leak("src/components/home.tsx", "@/components/platform/staff-list")).toHaveLength(1);
    expect(leak("src/components/help/help-menu.tsx", "./staff-help")).toHaveLength(1);
    expect(leak("src/app/account/page.tsx", "@/components/help/staff-help")).toHaveLength(1);
  });
  it("keeps staff screens, type imports and server files", () => {
    expect(leak("src/app/platform/help/page.tsx", "@/components/help/staff-help")).toEqual([]);
    expect(leak("src/components/help/staff-help.tsx", "@/components/platform/staff-side-frame")).toEqual([]);
    expect(leak("src/components/home.tsx", "@/server/platform/staff-menu")).toEqual([]);
    expect(inspectStaffBoundary("src/components/home.tsx", 'import type { Role } from "@/components/platform/staff-team";')).toEqual([]);
  });
});
