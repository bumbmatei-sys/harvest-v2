import { createElement as h, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import messages from "../../messages/en.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/workspaces/00000000-0000-0000-0000-000000000001/volunteers",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/components/shell-header-slot", () => ({
  ShellHeaderPortal: ({ children }: { children: ReactNode }) => h("div", { "data-shell-header-portal": "" }, children),
}));

vi.mock("@/components/phone-nav/narrow", () => ({
  useNarrow: () => true,
}));

vi.mock("@/components/crm/people-features", () => ({
  useOrganizationsOn: () => true,
  usePipelinesOn: () => true,
}));

// Render sheet contents inline during static markup rendering so we can inspect the real filter menu options.
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: { children: ReactNode }) => h("div", { "data-mock-sheet": "" }, children),
  SheetTrigger: ({ children }: { children: ReactNode }) => h("div", { "data-mock-sheet-trigger": "" }, children),
  SheetContent: ({ children }: { children: ReactNode }) => h("div", { "data-mock-sheet-content": "" }, children),
  SheetHeader: ({ children }: { children: ReactNode }) => h("div", {}, children),
  SheetTitle: ({ children }: { children: ReactNode }) => h("h2", {}, children),
  SheetClose: ({ children }: { children: ReactNode }) => h("div", {}, children),
}));

vi.mock("@/components/phone-nav/phone-sheet", () => ({
  PhoneSheet: ({ children }: { children: ReactNode }) => h("div", { "data-mock-phone-sheet": "" }, children),
  PhoneSheetTrigger: ({ children }: { children: ReactNode }) => h("div", { "data-mock-phone-sheet-trigger": "" }, children),
  PhoneSheetContent: ({ children }: { children: ReactNode }) => h("div", { "data-mock-phone-sheet-content": "" }, children),
  PhoneSheetClose: ({ children }: { children: ReactNode }) => h("div", {}, children),
  PhoneSheetCheck: ({ show }: { show?: boolean }) => (show ? h("span", { "data-check": "" }) : null),
  phoneSheetOption: "phone-sheet-option",
}));

import { FollowUpQueue } from "../../src/components/connect-admin/follow-up-queue";
import { VolunteersScreen } from "../../src/components/volunteers/volunteers-screen";
import { TaskMoreSheet, TaskToolbar } from "../../src/components/crm/tasks/task-toolbar";
import { taskQuery, taskQueryParams } from "../../src/lib/crm-tasks";
import { queueHref } from "../../src/lib/follow-up-ui";

const render = (element: ReactElement) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, children: element }));

const tenantId = "00000000-0000-0000-0000-000000000001";

describe("U03-10: phone search and filters", () => {
  it("1. Follow-up shows the people search input below lg and preserves q from the URL", () => {
    const html = render(
      h(FollowUpQueue, {
        tenantId,
        manage: true,
        views: ["new", "mine", "done"],
        states: ["all", "requested", "awaiting_assignment", "assigned", "attempted", "no_response", "connected", "closed", "withdrawn"],
        query: { state: "all", q: "esther" },
        nextCursor: null,
        hasCursor: false,
        rows: [
          {
            id: "case-1",
            state: "requested",
            name: "Esther Nkem",
            who: "Ruth Cole",
            when: "Today",
            planned: "",
            asked: "Asked on Dec 24",
          },
        ],
      }),
    );

    const searchIndex = html.indexOf('aria-label="Search people"');
    expect(searchIndex).toBeGreaterThan(-1);
    const wrapperStart = html.lastIndexOf("<div", searchIndex);
    const wrapper = html.slice(wrapperStart, searchIndex);
    expect(wrapper).not.toContain("max-lg:hidden");
    expect(html).toContain('value="esther"');
  });

  it("2. Volunteers shows the search input below lg on rota and teams and stops forcing query to empty", () => {
    const baseProps = {
      tenantId,
      tabs: ["rota", "teams", "requests", "availability"] as ("rota" | "teams" | "requests" | "availability")[],
      day: "2027-01-04",
      today: "2027-01-02",
      range: { from: "2027-01-04", to: "2027-01-10" },
      roster: { roles: [], slots: [], assignments: [], requests: [], availability: [], pending: 0 },
      names: { users: {}, contacts: {} },
      me: "user-1",
      manage: true,
      people: true,
      projects: true,
      timeZone: "UTC",
      servingUrl: "https://example.invalid/serve",
    };

    const rotaHtml = render(h(VolunteersScreen, { ...baseProps, tab: "rota" }));
    const rotaIdx = rotaHtml.indexOf('aria-label="Search shifts"');
    expect(rotaIdx).toBeGreaterThan(-1);
    const rotaGroupStart = rotaHtml.lastIndexOf('data-slot="input-group"', rotaIdx);
    expect(rotaHtml.slice(Math.max(0, rotaGroupStart - 40), rotaIdx)).not.toContain("max-lg:hidden");

    const teamsHtml = render(h(VolunteersScreen, { ...baseProps, tab: "teams" }));
    const teamsIdx = teamsHtml.indexOf('aria-label="Search teams"');
    expect(teamsIdx).toBeGreaterThan(-1);
    const teamsGroupStart = teamsHtml.lastIndexOf('data-slot="input-group"', teamsIdx);
    expect(teamsHtml.slice(Math.max(0, teamsGroupStart - 40), teamsIdx)).not.toContain("max-lg:hidden");

    const source = readFileSync("src/components/volunteers/volunteers-screen.tsx", "utf8");
    expect(source).not.toMatch(/useMediaQuery\(["']\(max-width:\s*1023\.98px\)["']\)\s*\?\s*""\s*:/);
    expect(source).toContain('useRemembered<string>("search", "")');
  });

  it("3. Tasks includes linked-record and due-date filters inside existing phone filter menus without extra standalone buttons", () => {
    const query = taskQuery.parse({ status: "open", assignee: "any", due: "upcoming", related: "person", q: "welcome" });
    const members = [{ id: "user-1", name: "Ruth Cole" }];

    const moreHtml = render(
      h(TaskMoreSheet, {
        query,
        members,
        currentUserId: "user-1",
        title: "Tasks",
        listsHref: `/workspaces/${tenantId}/crm/tasks/lists`,
      }),
    );
    expect(moreHtml).toContain('aria-label="Filter by due date"');
    expect(moreHtml).toContain('aria-label="Filter by link"');
    for (const value of ["overdue", "today", "upcoming", "none"]) {
      expect(moreHtml).toContain(`value="${value}"`);
    }
    for (const value of ["person", "company", "deal", "none"]) {
      expect(moreHtml).toContain(`value="${value}"`);
    }

    const toolbarHtml = render(
      h(TaskToolbar, {
        query,
        members,
        currentUserId: "user-1",
        counts: { today: 1, overdue: 1, upcoming: 2, done: 1 },
      }),
    );
    const sheetStart = toolbarHtml.indexOf("data-mock-sheet-content");
    const sheetEnd = toolbarHtml.indexOf("role=\"search\"");
    expect(sheetStart).toBeGreaterThan(-1);
    const sheetHtml = toolbarHtml.slice(sheetStart, sheetEnd);
    expect(sheetHtml).toContain('aria-label="Filter by due date"');
    expect(sheetHtml).toContain('aria-label="Filter by link"');
    // The unified phone keeps its existing Filter/More button with no new standalone filter button added.
    const filterTriggers = toolbarHtml.match(/aria-label="Filters"/g) ?? [];
    expect(filterTriggers).toHaveLength(1);
  });

  it("4. Shared list header & state persistence keep typed search in URL / remembered state and preserve desktop layout", () => {
    // Follow-up URL round-trip keeps q when opening a case and navigating back.
    expect(queueHref(`/workspaces/${tenantId}/connect/follow-up`, { state: "all", q: "esther" })).toBe(
      `/workspaces/${tenantId}/connect/follow-up?q=esther`,
    );
    // Tasks URL round-trip keeps q, due and related.
    const params = taskQueryParams(taskQuery.parse({ q: "welcome", due: "today", related: "company" }));
    expect(params.get("q")).toBe("welcome");
    expect(params.get("due")).toBe("today");
    expect(params.get("related")).toBe("company");

    const followUpSource = readFileSync("src/components/connect-admin/follow-up-queue.tsx", "utf8");
    expect(followUpSource).toContain("router.replace(queueHref(");
    expect(followUpSource).toContain("setSeen");
  });
});
