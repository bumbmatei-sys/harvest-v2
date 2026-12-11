import { vi } from "vitest";
import { runRoleMatrix } from "../helpers/role-matrix/run";
import { crmWorkCases, seedCrmWork } from "../helpers/role-matrix/crm-work";

// Synthetic keys only: endpoint creation and hosted-form publication stay inside the test database.
vi.stubEnv("HARVEST_WEBHOOK_SIGNING_KEY", "synthetic-role-matrix-webhook-signing-key-only");
vi.stubEnv("HARVEST_CRM_FORMS", "synthetic");
vi.stubEnv("HARVEST_CRM_FORMS_TEST_KEY", "a".repeat(64));
vi.stubEnv("DATABASE_URL", "postgresql://synthetic@127.0.0.1:5432/harvest_test");

runRoleMatrix(crmWorkCases, seedCrmWork);
