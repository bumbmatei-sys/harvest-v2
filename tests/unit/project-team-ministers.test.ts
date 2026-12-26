import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { ProjectTeam, type ProjectTeamProps } from "../../src/components/campaigns/project-team";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ refresh: () => undefined }) }));

const render = (element: ReactElement) => renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages, children: element }));
const props: ProjectTeamProps = { tenantId: "w", campaignId: "c", projectName: "Harvest week", manage: false, canInvite: false, groups: [], candidates: [], tasks: {}, invitations: [], invitesFailed: false, volunteersHref: null, ministersHref: null, servingUrl: "" };

// The project's Team is one of the ways into the ministers directory; the page passes the link only to a viewer who may open it.
it("offers Find ministers from a project's Team only when the page passes the way there", () => {
  const open = render(h(ProjectTeam, { ...props, ministersHref: "/workspaces/w/ministers" }));
  expect(open).toContain('href="/workspaces/w/ministers"');
  expect(open).toContain("Find ministers");
  expect(render(h(ProjectTeam, props))).not.toContain("Find ministers");
});

it("gives the ways to add people only to who may change the team", () => {
  expect(render(h(ProjectTeam, props))).not.toContain("Add someone");
  expect(render(h(ProjectTeam, { ...props, manage: true }))).toContain("Add someone");
});
