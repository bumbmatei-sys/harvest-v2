import { expect, it } from "vitest";
import { shareRouteHandlers } from "../../scripts/cf-share-route-handlers.mjs";

// The Worker build stores Next's app-route handler once. Each route must still answer for its own path, through its own module.
const entry = (page: string, strict = false, extra = "") => `(a,b,c)=>{${strict ? '"use strict";' : ""}c.d(b,{handler:()=>A,patchFetch:()=>z});var d=c(1);let v=new d.AppRouteRouteModule({definition:{page:"${page}",pathname:"x"}}),{workAsyncStorage:w,serverHooks:y}=v;function z(){return d.patch({workAsyncStorage:w})}async function A(a3){let d2="${page}";return B(a3,d2)}async function B(a3,d2){return [d2,v.page,w,a3${extra}]}}`;
const handler = (...entries: string[]) => `var modules=[${entries.join(",")}];export{modules};`;

async function answers(source: string) {
  const modules = new Function(source.replace("export{modules};", "return modules;"))() as ((a: unknown, b: object, c: unknown) => void)[];
  return Promise.all(modules.map(async (build) => {
    const exports: Record<string, () => (...args: unknown[]) => unknown> = {};
    const runtime = class { page: string; workAsyncStorage: string; constructor({ definition }: { definition: { page: string } }) { this.page = definition.page; this.workAsyncStorage = `storage of ${definition.page}`; } };
    const require = Object.assign(() => ({ AppRouteRouteModule: runtime, patch: (value: object) => value }),
      { d: (target: object, getters: object) => Object.assign(target, getters) });
    build(null, exports, require);
    return [await exports.handler()("request"), exports.patchFetch()()];
  }));
}

it("gives every route the same answers from one shared handler", async () => {
  const before = handler(entry("/api/one/route", true), entry("/api/two/route"));
  const { source: after, routes } = shareRouteHandlers(before);
  expect(routes).toBe(2);
  expect(after.match(/async function B\(/g)).toHaveLength(1);
  expect(await answers(after)).toEqual(await answers(before));
  expect((await answers(after))[1][0]).toEqual(["/api/two/route", "/api/two/route", "storage of /api/two/route", "request"]);
});

it("fails the build when one route's copy differs, or uses a name the shared one would not have", () => {
  expect(() => shareRouteHandlers(handler(entry("/api/one/route"), entry("/api/two/route", false, ",1")))).toThrow(/differs/);
  expect(() => shareRouteHandlers(handler(entry("/api/one/route", false, ",a"), entry("/api/two/route", false, ",a")))).toThrow(/does not have: a/);
});
