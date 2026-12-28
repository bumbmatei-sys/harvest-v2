import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { NOT_PAGES, stepsBack, upPath } from "../../src/lib/go-up";

const app = resolve(__dirname, "../../src/app");
/** Every page address, dynamic segments as `*`; route groups are not part of an address and a catch-all matches nothing above it. */
function pages(dir = app, parts: string[] = []): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => entry.isDirectory()
    ? pages(join(dir, entry.name), entry.name.startsWith("(") ? parts : [...parts, entry.name.startsWith("[[") ? "**" : entry.name.startsWith("[") ? "*" : entry.name])
    : entry.name === "page.tsx" ? [`/${parts.join("/")}`] : []);
}

describe("up", () => {
  it("knows every address above a page that has no page of its own", () => {
    const all = new Set(pages()), missing = new Set<string>();
    for (const page of all) {
      const parts = page.split("/");
      for (let length = 2; length < parts.length; length++) {
        const above = parts.slice(0, length).join("/");
        if (!all.has(above) && !all.has(`${above}/**`) && /^\/(workspaces|account)/.test(above)) missing.add(above);
      }
    }
    expect([...NOT_PAGES].sort()).toEqual([...missing].sort());
  });

  const m = "/workspaces/t1";
  it.each([
    [`${m}/campaigns/p1`, `${m}/campaigns`],
    [`${m}/campaigns/p1/boards`, `${m}/campaigns/p1`],
    [`${m}/campaigns`, `${m}/home`],
    [`${m}/crm/people/c1`, `${m}/crm/people`],
    [`${m}/crm/people/c1/statements/2026`, `${m}/crm/people/c1`],
    [`${m}/crm/people`, `${m}/home`],
    [`${m}/crm/deals/d1`, `${m}/crm/pipelines`],
    [`${m}/events/e1`, `${m}/events`],
    [`${m}/events/e1/edit`, `${m}/events/e1`],
    [`${m}/crm/forms/f1`, `${m}/crm/forms`],
    [`${m}/products/x1`, `${m}/products`],
    [`${m}/communities/c1/edit`, `${m}/communities`],
    [`${m}/docs/d1`, `${m}/docs`],
    [`${m}/home`, "/"],
    ["/account/notes/n1", "/account/notes"],
    ["/account", "/"],
  ])("%s goes up to %s", (from, to) => expect(upPath(from)).toBe(to));

  it("takes a task list opened from Task lists back there", () => {
    expect(upPath(`${m}/crm/tasks`, new URLSearchParams("project=p1"))).toBe(`${m}/crm/tasks/lists`);
  });

  it.each([["social/compose", "social/planner"], ["crm/settings/fields", "crm/people"], ["crm/settings/pipelines", "crm/pipelines"], ["giving/ways-to-give", "giving/gifts"]])(
    "%s goes up to its section, not past it to Home", (from, to) => expect(upPath(`${m}/${from}`)).toBe(`${m}/${to}`));

  it("goes back only when the target is directly under the current page", () => {
    const list = "http://h/l?q=a", record = "http://h/l/1", other = "http://h/o";
    expect(stepsBack([list, record], 1, "/l")).toBe(1);
    // A sheet that was closed on the record leaves a second entry of it.
    expect(stepsBack([list, record, record], 2, "/l")).toBe(2);
    expect(stepsBack([list, other, record], 2, "/l")).toBe(0);
    expect(stepsBack([record], 0, "/l")).toBe(0);
  });

  it("never steps back to reach the address one is already on", () => {
    // "Reload latest version" asks to leave for this same page while its dialog's entry is a copy of it.
    expect(stepsBack(["http://h/e", "http://h/e"], 1, "/e", true)).toBe(0);
  });

  it("tells a course from its own lessons, where the path is the same", () => {
    const course = "http://h/c/learn", lesson = "http://h/c/learn?lesson=2", learning = "http://h/learning";
    // A closed drawer left a second entry of the lesson; the course is not under it, so it takes this page's place.
    expect(stepsBack([course, learning, lesson, lesson], 3, "/c/learn")).toBe(0);
    expect(stepsBack([course, lesson, lesson], 2, "/c/learn")).toBe(2);
    expect(stepsBack([course, "http://h/c/learn?lesson=1", lesson], 2, "/c/learn")).toBe(2);
  });

  it("takes somewhere pressed by its whole address: the same path with another query is another page", () => {
    const list = "http://h/l?q=a", record = "http://h/l/1";
    expect(stepsBack([list, record], 1, "/l?q=a", true)).toBe(1);
    expect(stepsBack([list, record], 1, "/l?q=b", true)).toBe(0);
    expect(stepsBack(["http://h/c?draft=1", "http://h/c"], 1, "/c?draft=2", true)).toBe(0);
  });

  it("has no unapproved page-level router.back() or history.back() in src/components or src/offline", () => {
    const root = resolve(__dirname, "../..");
    const allowed = new Set([
      "src/components/side-pane/side-pane-context.tsx",
      "src/components/crm/reports/reports-phone-unified.tsx",
    ]);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : /\.[tj]sx?$/.test(entry.name) ? [full] : [];
    });
    const hits: string[] = [];
    for (const dir of ["src/components", "src/offline"]) {
      for (const file of walk(join(root, dir))) {
        const rel = file.slice(root.length + 1);
        if (allowed.has(rel)) continue;
        const text = readFileSync(file, "utf8");
        if (/\b(?:router|history)\.back\(\)/.test(text)) hits.push(rel);
      }
    }
    expect(hits).toEqual([]);
  });
});
