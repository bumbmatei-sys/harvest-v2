import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import messages from "../../messages/en.json";
import { EventRowBody } from "../../src/components/link-in-bio/blocks/bio-events";

it("names the time zone beside an event's time on a link page", () => {
  const event = { slug: "a", title: "Service", startsAt: "2027-03-06T15:00:00Z", timeZone: "America/New_York", online: true, location: null };
  const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", timeZone: "UTC", messages, children: createElement(EventRowBody, { event }) }));
  expect(html).toContain("10:00 AM EST");
});
