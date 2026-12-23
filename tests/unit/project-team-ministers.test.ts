import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import messages from "../../messages/en.json";
import { ProjectTeam } from "../../src/components/campaigns/project-team";

const render = (element: ReactElement) => renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, children: element }));

// The project's Team is one of the ways into the ministers directory; the page passes the link only to a viewer who may open it.
it("offers Find ministers from a project's Team only when the page passes the way there", () => {
  const open = render(h(ProjectTeam, { members: [], volunteersHref: null, ministersHref: "/workspaces/w/ministers" }));
  expect(open).toContain('href="/workspaces/w/ministers"');
  expect(open).toContain("Find ministers");
  expect(render(h(ProjectTeam, { members: [], volunteersHref: null }))).not.toContain("Find ministers");
});
