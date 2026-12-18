import { vi } from "vitest";

// The synthetic Social gate (which the combined inbox shares) opens with Communities, before the gate module loads.
vi.hoisted(() => { process.env.HARVEST_COMMUNITIES = "enabled"; });

import { runRoleMatrix } from "../helpers/role-matrix/run";
import { inboxCases, seedInbox } from "../helpers/role-matrix/inbox";

runRoleMatrix(inboxCases, seedInbox);
