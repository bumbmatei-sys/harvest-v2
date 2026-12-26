import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

// React keeps the elements of a part only while the part is the same component. A part defined inside Calendar is a new one on every redraw, which
// rebuilds the whole calendar (day buttons included) and can lose a tap: every part must be the same function from one redraw to the next.
const given: Record<string, unknown>[] = [];
vi.mock("react-day-picker", () => ({ DayPicker: (props: { components: Record<string, unknown> }) => { given.push(props.components); return null; }, getDefaultClassNames: () => ({}) }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key, useFormatter: () => ({ dateTime: () => "", number: () => "" }) }));

test("the calendar hands the day picker the same parts on every redraw", async () => {
  const { Calendar } = await import("../../src/components/ui/calendar");
  renderToStaticMarkup(createElement(Calendar));
  renderToStaticMarkup(createElement(Calendar));
  const [first, second] = given as [Record<string, unknown>, Record<string, unknown>];
  expect(Object.keys(first).sort()).toEqual(["Chevron", "DayButton", "Root", "WeekNumber"]);
  for (const name of Object.keys(first)) expect(second[name], name).toBe(first[name]);
});
