import { vi } from "vitest";

// The synthetic Social gate opens with Communities, before the gate module seeds its in-memory inbox.
vi.hoisted(() => { process.env.HARVEST_COMMUNITIES = "enabled"; });

import { runRoleMatrix } from "../helpers/role-matrix/run";
import { seedSocialOps, socialOpsCases, socialOpsCollaborators } from "../helpers/role-matrix/social-ops";

runRoleMatrix(socialOpsCases, seedSocialOps, socialOpsCollaborators);
