import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { assertSameManifests, evaluateManifests, shareClientModules } from "../../scripts/cf-share-manifests.mjs";

// The shapes OpenNext emits: a shared chunks array, a shared map, an inline map, and a route module.
const HANDLER = `import path from "node:path";
function load(p){const vaaa=["1","static/chunks/1.js","2","static/chunks/2.js"],vbbb={"/a.js":{id:1,name:"*",chunks:vaaa,async:!1}};
if(p==="/one")return globalThis.__RSC_MANIFEST["/one"]={moduleLoading:{prefix:"/_next/"},clientModules:vbbb},1;
if(p==="/two")return globalThis.__RSC_MANIFEST["/two"]={clientModules:{"/b.js":{id:"2",name:"*",chunks:[],async:!0},"/a.js":{id:1,name:"*",chunks:vaaa,async:!1}}},1;}
var route=()=>{globalThis.__RSC_MANIFEST["/api/route"]={clientModules:{"/a.js":{id:1,name:"*",chunks:["1","static/chunks/1.js","2","static/chunks/2.js"],async:!1}},ssrModuleMapping:{}}};
`;

const run = (source: string) => {
  const context = vm.createContext({ __RSC_MANIFEST: {} });
  vm.runInContext(`${source.replace(/^import .*$/m, "")}\nload("/one");load("/two");route();`, context);
  return context;
};

describe("sharing the client-module entries of the Worker's manifests", () => {
  it("keeps every page's manifest, key order included, and stores each entry once", () => {
    const { source, pages, maps, entries } = shareClientModules(HANDLER);
    expect({ pages, maps, entries }).toEqual({ pages: 3, maps: 3, entries: 2 });
    expect(assertSameManifests(HANDLER, source)).toBe(3);
    expect(evaluateManifests(source)).toEqual(evaluateManifests(HANDLER));
    expect(JSON.stringify(run(source).__RSC_MANIFEST)).toBe(JSON.stringify(run(HANDLER).__RSC_MANIFEST));
  });

  it("gives each page its own map of frozen entries", () => {
    const manifests = run(shareClientModules(HANDLER).source).__RSC_MANIFEST;
    const two = manifests["/two"].clientModules;
    const route = manifests["/api/route"].clientModules;
    expect(two).not.toBe(route);
    expect(two["/a.js"]).toBe(route["/a.js"]);
    expect(Object.isFrozen(two["/a.js"])).toBe(true);
    expect(Object.isFrozen(two["/a.js"].chunks)).toBe(true);
    two["/a.js"] = null;
    expect(route["/a.js"]).not.toBeNull();
  });

  it("fails when a page's manifest is not the same afterwards", () => {
    const { source } = shareClientModules(HANDLER);
    expect(() => assertSameManifests(HANDLER, source.replace('{id:"2"', '{id:"3"'))).toThrow("/two changed");
    expect(() => assertSameManifests(HANDLER, source.replace("static/chunks/2.js", "static/chunks/3.js"))).toThrow("changed");
  });

  it.each([
    ["an entry with another field", HANDLER.replace("async:!0}", "async:!0,extra:1}"), "unexpected shape"],
    ["an entry built by a call", HANDLER.replace('{id:"2",name:"*",chunks:[],async:!0}', "entry()"), "unexpected shape"],
    ["a computed value", HANDLER.replace('id:"2"', "id:next()"), "unexpected value"],
    ["a spread map", HANDLER.replace('{"/b.js":', '{...more,"/b.js":'), "unexpected client module"],
    ["a map that is not a literal", HANDLER.replace("clientModules:vbbb", "clientModules:build()"), "not an object literal"],
    ["a variable declared twice", `${HANDLER}var vaaa=[];`, "expected one declaration of vaaa"],
    ["no manifests", "export const handler = 1;", "no client reference manifest"],
  ])("fails on %s", (_name, source, message) => {
    expect(() => shareClientModules(source)).toThrow(message);
  });
});
