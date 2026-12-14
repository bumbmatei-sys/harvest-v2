import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { newsletterOpsCases, newsletterOpsCollaborators, seedNewsletterOps } from "../helpers/role-matrix/newsletter-ops";

vi.mock("@/server/storage", async (original) => {
  const { eventStorage } = await import("../helpers/role-matrix/event-storage");
  return { ...await original<typeof import("@/server/storage")>(), getStorage: eventStorage, getFileStorage: eventStorage, imageStorage: () => eventStorage };
});

// Automations run only behind their synthetic switch; the provider stays the in-memory synthetic one.
vi.stubEnv("HARVEST_NEWSLETTER_AUTOMATIONS", "1");

runRoleMatrix(newsletterOpsCases, seedNewsletterOps, newsletterOpsCollaborators);
