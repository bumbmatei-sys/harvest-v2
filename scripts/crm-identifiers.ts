import { createPool } from "../src/db/pool";
import { rotateCrmIdentifiers, sealQuarantinedIdentifiers } from "../src/server/crm-identifier-maintenance";

// Operator only: runs as the database owner (DATABASE_URL_UNPOOLED, the migration connection).
//   npm run crm:identifiers -- seal check|run     seal the rows the CRM encryption migration (`*_crm_contact_encryption`) moved into quarantine
//   npm run crm:identifiers -- rotate check|run   move every value to the current key versions
// Off in production until the Gate 5 activation is approved (CRM keys are hard-off there).
const [job, mode = "check"] = process.argv.slice(2);
if (process.env.HARVEST_CRM_IDENTIFIERS_ENABLED === "1" && process.env.NODE_ENV !== "production" &&
    process.env.HARVEST_ENV !== "production" && process.env.VERCEL_ENV !== "production") {
  let pool: ReturnType<typeof createPool> | undefined;
  try {
    if ((job !== "seal" && job !== "rotate") || (mode !== "check" && mode !== "run")) throw new Error("CRM_IDENTIFIERS_USAGE");
    const url = process.env.DATABASE_URL_UNPOOLED;
    if (!url) throw new Error("CRM_IDENTIFIERS_DATABASE_URL_MISSING");
    pool = createPool(url, 1);
    const result = job === "seal" ? await sealQuarantinedIdentifiers(pool, mode) : await rotateCrmIdentifiers(pool, mode);
    console.info(result);
    if (("failed" in result && result.failed) || ("conflicts" in result && (result.conflicts || result.invalid)) || result.remaining) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error && error.message.startsWith("CRM_") ? error.message : "crm_identifiers_failed");
    process.exitCode = 1;
  } finally {
    await pool?.end();
  }
} else {
  console.error("crm_identifiers_disabled");
  process.exitCode = 1;
}
