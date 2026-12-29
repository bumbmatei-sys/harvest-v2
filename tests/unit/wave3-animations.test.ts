import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { Users } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { kanbanCardStyle, resolveKanbanDropAnimation } from "../../src/components/board/kanban-board";
import { ProjectMetricCard } from "../../src/components/campaigns/project-metric-card";
import { LessonComplete, didConfirmLessonCompletion } from "../../src/components/catalog/lesson-progress";
import { ReportStatCards, shouldPulseStatValue } from "../../src/components/crm/reports/report-stat-cards";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

const render = (element: ReactElement) => renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", timeZone: "UTC", messages, children: element }));

describe("Wave 3 Track D animation safeguards", () => {
  describe("KanbanBoard helpers", () => {
    it("returns a crisp dropAnimation normally and null under reduced motion", () => {
      expect(resolveKanbanDropAnimation(false)).toEqual({
        duration: 180,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
      });
      expect(resolveKanbanDropAnimation(true)).toBeNull();
    });

    it("uses translate-only transforms without scale distortion and strips transition under reduced motion", () => {
      expect(kanbanCardStyle(false, { x: 10, y: 20, scaleX: 1.2, scaleY: 0.9 }, "transform 200ms ease", false)).toBeUndefined();
      expect(kanbanCardStyle(true, { x: 10, y: 20, scaleX: 1.2, scaleY: 0.9 }, "transform 200ms ease", false)).toEqual({
        transition: "transform 200ms ease",
        transform: "translate3d(10px, 20px, 0)",
      });
      expect(kanbanCardStyle(true, { x: 10, y: 20, scaleX: 1.2, scaleY: 0.9 }, "transform 200ms ease", true)).toEqual({
        transition: undefined,
        transform: "translate3d(10px, 20px, 0)",
      });
    });
  });

  describe("ProjectMetricCard", () => {
    it("renders reduced-motion-safe height/background transitions on the 24 tick spans with tabular-nums verbatim", () => {
      const html = render(h(ProjectMetricCard, { label: "Members", icon: Users, value: "$1,250", of: "of $2,000", percent: 50, "data-metric": "budget" }));
      expect(html).toContain("tabular-nums");
      expect(html).toContain("$1,250");
      expect(html).toContain("of $2,000");
      expect(html.match(/transition-\[height,background-color\] duration-200 ease-out motion-reduce:transition-none/g)).toHaveLength(24);
      expect(html).not.toContain("animate-in");
    });
  });

  describe("ReportStatCards", () => {
    it("pulses only on subsequent non-null, non-word value changes", () => {
      expect(shouldPulseStatValue("100", "100")).toBe(false);
      expect(shouldPulseStatValue("100", "125")).toBe(true);
      expect(shouldPulseStatValue(null, "10")).toBe(false);
      expect(shouldPulseStatValue("10", null)).toBe(false);
      expect(shouldPulseStatValue("Not counted", "Still none", true)).toBe(false);
    });

    it("keeps all 32 TickProgress fills mounted with opacity transitions and zero initial-load animation", () => {
      const html = render(h(ReportStatCards, {
        stats: [
          { id: "count", name: "Total", value: "42", ratio: 0.5, color: "bg-primary" },
          { id: "hidden", name: "Small", value: null, ratio: null, color: "bg-primary" },
          { id: "words", name: "Note", value: "Not counted", words: true, color: "bg-primary" },
        ],
      }));
      expect(html).toContain('data-testid="report-hidden"');
      expect(html).toContain("Not counted");
      expect(html).toContain("tabular-nums");
      expect(html).not.toContain("animate-in");
      // 2 stats with ratio defined * 32 ticks each = 64 mounted fill spans
      expect(html.match(/transition-opacity duration-200 ease-out motion-reduce:transition-none/g)).toHaveLength(64);
    });
  });

  describe("LessonComplete", () => {
    it("animates checkmark strictly on confirmed false -> true transition", () => {
      expect(didConfirmLessonCompletion(false, true, true)).toBe(true);
      expect(didConfirmLessonCompletion(false, true, false)).toBe(false);
      expect(didConfirmLessonCompletion(true, true, true)).toBe(false);
      expect(didConfirmLessonCompletion(true, false, true)).toBe(false);
    });

    it("reserves width with overlapping labels on default button and does not animate checkmark on initial completed mount", () => {
      const html = render(h(LessonComplete, { slug: "course-a", lesson: "lesson-1", completed: true, onChange: () => {} }));
      expect(html).toContain("inline-grid");
      expect(html).toContain("col-start-1 row-start-1");
      expect(html).toContain("transition-[background-color,border-color,color] duration-150 motion-reduce:transition-none");
      expect(html).toContain('aria-pressed="true"');
      expect(html).toContain("data-lesson-complete");
      expect(html).not.toContain("animate-in");
    });

    it("keeps compact pill fixed full-width rounded-full", () => {
      const html = render(h(LessonComplete, { slug: "course-a", lesson: "lesson-1", completed: false, compact: true, onChange: () => {} }));
      expect(html).toContain("h-11 w-full rounded-full");
      expect(html).toContain("motion-reduce:transition-none");
      expect(html).toContain('aria-pressed="false"');
    });
  });
});
