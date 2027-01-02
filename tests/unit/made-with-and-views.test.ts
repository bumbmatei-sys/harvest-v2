import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";
import { MadeWithHarvest, wheat } from "@/components/brand/made-with-harvest";
import { PhoneViewsChart } from "@/components/charts/lazy-charts";

const draw = (node: React.ReactNode) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages, timeZone: "UTC" } as unknown as React.ComponentProps<typeof NextIntlClientProvider>, node));

describe("Made with Harvest", () => {
  it("puts the wheat right before the word Harvest and reads as the three words", () => {
    const Line = () => createElement(MadeWithHarvest, null, useTranslations("HostedForm").rich("madeWith", { wheat }));
    const html = draw(createElement(Line));
    expect(html.indexOf("Made with")).toBeLessThan(html.indexOf("<img"));
    expect(html.indexOf("<img")).toBeLessThan(html.lastIndexOf("Harvest</span>"));
    expect(html.replace(/<[^>]+>/g, "")).toBe("Made with Harvest");
  });
});

describe("the public ministry page", () => {
  it("signs with the same line as every other public page", () => {
    const Line = () => createElement(MadeWithHarvest, null, useTranslations("PublicMinistry").rich("madeWith", { wheat }));
    expect(draw(createElement(Line)).replace(/<[^>]+>/g, "")).toBe("Made with Harvest");
    expect(readFileSync("src/components/public-ministry/ministry-page.tsx", "utf8")).toContain('t.rich("madeWith", { wheat })');
  });
});

describe("the phone's views chart with nothing to plot", () => {
  it("is a small card with its title and one line, not a tall empty chart", () => {
    const html = draw(createElement(PhoneViewsChart, { title: "Audience growth", points: [{ day: "2027-01-01", value: null, availability: "unavailable" }], timezone: "UTC", unavailableLabel: "No growth yet" }));
    expect(html).toContain("Audience growth");
    expect(html).toContain("No growth yet");
    expect(html).not.toContain("h-44");
    expect(html).not.toContain("h-[268px]");
  });
});
