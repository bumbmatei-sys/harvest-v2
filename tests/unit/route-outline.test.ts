import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { outlineFor, outlinePages } from "../../src/lib/route-outline";

// Every page in the source tree, written as the registry writes it (route groups left out).
const pages = (readdirSync("src/app", { recursive: true }) as string[]).filter((name) => /(^|[/\\])page\.tsx$/.test(name))
  .map((name) => "/" + name.split(/[/\\]/).slice(0, -1).filter((part) => !part.startsWith("(")).join("/"));
const listed = Object.values(outlinePages).flat();

describe("the shape drawn when a page change starts", () => {
  it("is listed for every page: add a new page to src/lib/route-outline.ts", () => {
    expect(pages.filter((page) => !listed.includes(page))).toEqual([]);
  });
  it("lists no page that is gone and none twice", () => {
    expect(listed.filter((page) => !pages.includes(page))).toEqual([]);
    expect(listed.filter((page, at) => listed.indexOf(page) !== at)).toEqual([]);
  });
  it("picks the most exact page for an address", () => {
    expect(outlineFor("/workspaces/t/home")).toBe("overview");
    expect(outlineFor("/workspaces/t/calendar")).toBe("calendar");
    expect(outlineFor("/workspaces/t/crm/people")).toBe("list");
    expect(outlineFor("/workspaces/t/crm/people/9d1f")).toBe("record");
    expect(outlineFor("/workspaces/t/events/new")).toBe("editor");
    expect(outlineFor("/workspaces/t/events/9d1f")).toBe("record");
    expect(outlineFor("/communities/grace/chat")).toBe("chat");
    expect(outlineFor("/workspaces/t/communities/joined/grace")).toBe("article");
    expect(outlineFor("/workspaces/t/communities/joined/grace/forum")).toBe("article");
    expect(outlineFor("/nothing/like/this")).toBe("list");
  });
});
