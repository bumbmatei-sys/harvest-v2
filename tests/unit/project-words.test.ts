import { describe, expect, it } from "vitest";
import messages from "../../messages/en.json";

// The campaigns app is called Projects on screen (founder, 23 Dec 2026). Fundraising, newsletter and ad campaigns keep the word;
// internal names (keys, routes, placeholders) keep `campaign`.
const projectTexts = ["CampaignWizard", "CampaignInvitation", "CampaignBoards", "ConnectLinks", "ConnectMinistry", "ChurchNetworkSettings", "FollowUp", "LandingEditor", "SidePane",
  "CampaignDashboard", "CampaignCharts", "ComponentsAppShell.campaigns", "ComponentsAppShell.createCampaign", "Errors.campaignNotFound", "Crm.sourceFilters.campaigns", "Crm.sourceInvalidNotice",
  "Connect.linkNotFound", "Connect.outcomeCampaignArchived", "MembersSettings.areas.campaigns", "CrmForms.settings.submission.hiddenCampaign",
  "Fundraising.campaignNotFound", "Fundraising.fields.campaign", "Fundraising.fields.goalFromBudget", "Fundraising.linkedCampaign",
  "Ledger.campaign", "Ledger.allCampaigns", "MinistryHome.recentKind.campaign", "MinistryHome.dashboard.taskKinds.campaign"];

function texts(value: unknown, path: string): [string, string][] {
  return typeof value === "string" ? [[path, value]] : Object.entries(value as Record<string, unknown>).flatMap(([key, item]) => texts(item, `${path}.${key}`));
}

describe("Projects wording", () => {
  it("no Projects text says campaign", () => {
    const found = projectTexts.flatMap((path) => {
      const value = path.split(".").reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], messages);
      expect(value, path).toBeDefined();
      return texts(value, path);
    });
    // Placeholders such as {campaign} are names in code, not words on screen; a plural branch such as "one {campaign}" is a word.
    expect(found.filter(([, text]) => /campaign/i.test(text.replace(/(?<!(?:zero|one|two|few|many|other|=\d+) )\{[A-Za-z]+\}|\{[A-Za-z]+,/g, ""))).map(([path]) => path)).toEqual([]);
  });
});
