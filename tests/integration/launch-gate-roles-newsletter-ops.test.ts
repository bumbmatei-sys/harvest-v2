import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { newsletterOpsCases, newsletterOpsCollaborators, seedNewsletterOps } from "../helpers/role-matrix/newsletter-ops";

// Automations run only behind their synthetic switch; the provider stays the in-memory synthetic one.
vi.stubEnv("HARVEST_NEWSLETTER_AUTOMATIONS", "1");

runRoleMatrix(newsletterOpsCases, seedNewsletterOps, newsletterOpsCollaborators);
