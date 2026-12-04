import { randomBytes } from "node:crypto";

// HC-DEC5: CRM email addresses, phone numbers and handles are stored only sealed, so every test process gets its own
// random, test-only encryption and fingerprint keys (never a real key). A test that needs other keys stubs its own.
process.env.CRM_CONTACT_KEK_V1 ||= randomBytes(32).toString("hex");
process.env.CRM_LOOKUP_KEY_V1 ||= randomBytes(32).toString("hex");
