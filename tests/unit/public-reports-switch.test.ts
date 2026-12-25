import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import messages from "../../messages/en.json";
import { BioPageView } from "@/components/link-in-bio/bio-view";
import { GiveFlow } from "@/components/public-ministry/give-flow";
import { emptyBioDefinition, type BioView } from "@/lib/link-in-bio";
import type { PublicMinistryModel } from "@/lib/public-ministry";
import { publicReportsEnabled } from "@/server/public-reports-mode";
import { respondToBioGivingReport } from "@/server/link-in-bio-public";
import { respondToGiveReport } from "@/server/give-page-public";
import { workerSettings, type readWorkerSettings } from "@/server/worker-settings";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, back() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

const draw = (element: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: messages as never, timeZone: "UTC", children: null } as never, element));

describe("the switch for Report on public pages", () => {
  it("is its own switch: on where it says enabled, and by itself only outside production", () => {
    expect(publicReportsEnabled({ NODE_ENV: "development" })).toBe(true);
    expect(publicReportsEnabled({ NODE_ENV: "development", HARVEST_PUBLIC_REPORTS: "disabled" })).toBe(false);
    expect(publicReportsEnabled({ NODE_ENV: "production", HARVEST_ENV: "staging" })).toBe(false);
    expect(publicReportsEnabled({ NODE_ENV: "production", HARVEST_ENV: "staging", HARVEST_PUBLIC_REPORTS: "enabled" })).toBe(true);
    expect(publicReportsEnabled({ NODE_ENV: "production", HARVEST_ENV: "production" })).toBe(false);
    expect(publicReportsEnabled({ NODE_ENV: "production", HARVEST_ENV: "production", HARVEST_PUBLIC_REPORTS: "1" })).toBe(false);
  });

  it("is on in the staging settings and named, off, in the production values", () => {
    expect(readFileSync("tests/cf07/prepare-staging.ts", "utf8")).toContain('HARVEST_PUBLIC_REPORTS: "enabled"');
    expect(JSON.parse(readFileSync("cloudflare/production.json", "utf8")).CF08_PRODUCTION_PUBLIC_REPORTS).toBe("disabled");
  });

  it("answers 404 when off, and on the hosted Worker answers as anywhere else when on", async () => {
    // A request with no origin and no address is refused before the database; a wrong content type only after the switch, origin and address.
    const post = () => new Request("https://app.harvest-fixture.org/l/sample-church-example/report", { method: "POST",
      headers: { origin: "https://app.harvest-fixture.org", "cf-connecting-ip": "203.0.113.20", "content-type": "text/plain" }, body: "x" });
    const context = { params: Promise.resolve({ handle: "sample-church-example", slug: "sample-church-example" }) };
    const settings = { authSecret: "s".repeat(40), origin: "https://app.harvest-fixture.org" } as ReturnType<typeof readWorkerSettings>;
    vi.stubEnv("BETTER_AUTH_URL", "https://app.harvest-fixture.org");
    try {
      for (const [value, status] of [["disabled", 404], ["enabled", 415]] as const) {
        vi.stubEnv("HARVEST_PUBLIC_REPORTS", value);
        for (const respond of [respondToBioGivingReport, respondToGiveReport]) {
          expect((await workerSettings.run(settings, () => respond(post(), context))).status).toBe(status);
        }
      }
    } finally { vi.unstubAllEnvs(); }
  });

  it("shows the Report link on the pages only when on", () => {
    const definition = emptyBioDefinition("Sample Church Example");
    const view = (reports: boolean) => ({ handle: "sample-church-example", ministryName: "Sample Church Example", name: "Sample Church Example", bio: "", tabs: [],
      layout: definition.layout, showCover: false, photoAlign: definition.photoAlign, iconStyle: definition.iconStyle, hasPhoto: false, hasCover: false,
      scheme: definition.scheme, buttons: definition.buttons, brandTheme: null, socials: [], reports }) as unknown as BioView;
    const model = { handle: "sample-church-example", name: "Sample Church Example", shareUrl: "https://app.harvest-fixture.org/@sample-church-example" } as unknown as PublicMinistryModel;
    for (const reports of [true, false]) {
      expect(draw(createElement(BioPageView, { view: view(reports), handle: "sample-church-example" })).includes("data-giving-report")).toBe(reports);
      expect(draw(createElement(GiveFlow, { model, give: { funds: [], methods: [] }, reports })).includes("data-giving-report")).toBe(reports);
    }
  });
});
