import ts from "typescript";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Violation = { rule: "i18n" | "color" | "consent-gate" | "day"; line: number; text: string };
/** Approved illustrations keep the founder's own colours in both themes (the onboarding drawings): this one generated file, nothing else. */
const ARTWORK = "components/onboarding/art.ts";
const userAttributes = /^(?:aria-label|aria-description|alt|title|placeholder|label|tooltip|description)$/;
const rawColor = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\s*\(/i;
// `(?<!-)`: the section accent tokens (`text-accent-blue`, theme-registry SECTION_ACCENTS) are theme utilities, not Tailwind's `accent-blue` palette class.
const palette = /(?<!-)\b(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|fill|stroke|shadow|accent|caret|decoration|divide|from|via|to)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?=[/\s"'`\]]|$)/;

export function inspectSource(source: string, file = "component.tsx"): Violation[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const errors: Violation[] = [];
  const report = (rule: Violation["rule"], node: ts.Node, value: string) => {
    if (value.trim()) errors.push({ rule, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text: value.trim().slice(0, 90) });
  };
  function rendered(node: ts.Node | undefined) {
    if (!node) return;
    if (ts.isStringLiteralLike(node)) report("i18n", node, node.text);
    else if (ts.isTemplateExpression(node)) {
      const text = node.head.text + node.templateSpans.map((span) => span.literal.text).join("");
      report("i18n", node, text);
    } else if (ts.isConditionalExpression(node)) { rendered(node.whenTrue); rendered(node.whenFalse); }
    else if (ts.isBinaryExpression(node) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(node.operatorToken.kind)) {
      rendered(node.left); rendered(node.right);
    } else if (ts.isParenthesizedExpression(node)) rendered(node.expression);
  }
  // A calendar day held as local midnight must not reach the app's formatter, which prints in UTC (src/lib/calendar-day.ts).
  const localMidnight = (node: ts.Expression) =>
    (ts.isCallExpression(node) && /^(?:dayDate|fromIso|parseISO|startOfDay)$/.test(node.expression.getText(sf)))
    || (ts.isNewExpression(node) && node.expression.getText(sf) === "Date" && ((node.arguments?.length ?? 0) > 1 || /T00:00:00[`"']$/.test(node.arguments?.[0]?.getText(sf) ?? "")));
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && /\.(?:dateTime|dateTimeRange)$/.test(node.expression.getText(sf)) && node.arguments[0] && localMidnight(node.arguments[0])) report("day", node, node.getText(sf));
    // A plain day is written as that day in every zone only when the formatter is told UTC; the default is the ministry's or the person's zone.
    if (ts.isCallExpression(node) && /\.(?:dateTime|dateTimeRange)$/.test(node.expression.getText(sf)) && node.arguments[0] && /^(?:printableDay|expiryDay)\(/.test(node.arguments[0].getText(sf))
      && !node.arguments.slice(1).some((argument) => argument.getText(sf).includes('timeZone: "UTC"'))) report("day", node, node.getText(sf));
    if (ts.isJsxText(node)) report("i18n", node, node.text);
    if (ts.isJsxAttribute(node) && userAttributes.test(node.name.getText(sf))) {
      if (node.initializer && ts.isStringLiteral(node.initializer)) rendered(node.initializer);
      else if (node.initializer && ts.isJsxExpression(node.initializer)) rendered(node.initializer.expression);
    }
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) rendered(node.expression);
    // Errors and feedback outside JSX must also go through the catalogue.
    if (ts.isNewExpression(node) && /(?:Error|InvalidStoredFile)$/.test(node.expression.getText(sf))) {
      for (const arg of node.arguments ?? []) if ((ts.isStringLiteralLike(arg) && !/^[A-Z_]+$/.test(arg.text)) || ts.isTemplateExpression(arg)) rendered(arg);
    }
    if (ts.isCallExpression(node) && /^set(?:Error|Message|Phase)$/.test(node.expression.getText(sf))) rendered(node.arguments[0]);
    // Toasts: the title and the description option must come from the catalogue (src/lib/toast.ts).
    if (ts.isCallExpression(node) && /^(?:notify|toast)\.(?:success|error|info)$/.test(node.expression.getText(sf))) {
      rendered(node.arguments[0]);
      const options = node.arguments[1];
      // Option text may not hide a raw string: description, label and action/cancel labels are checked; a spread is rejected.
      const checkOptions = (object: ts.ObjectLiteralExpression, nested: boolean) => {
        for (const property of object.properties) {
          if (ts.isSpreadAssignment(property)) { report("i18n", property, `toast options spread: ${property.expression.getText(sf)}`); continue; }
          if (!ts.isPropertyAssignment(property)) continue;
          const name = property.name.getText(sf);
          if (/^(?:description|label)$/.test(name)) rendered(property.initializer);
          else if (!nested && /^(?:action|cancel)$/.test(name) && ts.isObjectLiteralExpression(property.initializer)) checkOptions(property.initializer, true);
        }
      };
      if (options && ts.isObjectLiteralExpression(options)) checkOptions(options, false);
    }
    if (!file.endsWith("theme-registry.ts") && !file.endsWith(ARTWORK) && (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node))) {
      if (rawColor.test(node.text) || palette.test(node.text)) report("color", node, node.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  if (file.endsWith("css") && (rawColor.test(source) || palette.test(source))) {
    errors.push({ rule: "color", line: 1, text: "CSS must reference semantic variables; define color values in theme-registry.ts" });
  }
  return errors;
}

/**
 * HC-DEC1b consent-gate guard. A module that imports a message provider, or one of the known sender entry points, must
 * reference the consent gate (`src/server/consent-gate.ts`: import it and call `mayContact`), or be listed below with the reason
 * it is outside the consent ledger. A new sender therefore cannot be added without either the gate or a reviewed exception.
 * No sender for newsletter, follow-up or Auto-DM exists yet; this guard is what makes the first one call the gate.
 */
export const SENDER_PROVIDER_PACKAGES = ["resend", "nodemailer", "@sendgrid/mail", "postmark", "twilio", "zernio"];
/** Known sender entry points (module basenames). */
export const SENDER_ENTRY_MODULES = ["email", "community-email-sender", "connect-invitation-email", "team-invitation-email", "booking-email", "staging-email-transport"];
export const CONSENT_GATE_EXEMPTIONS: Record<string, string> = {
  "src/server/email.ts": "Sign-in code only: authentication, not a consent purpose.",
  "src/server/auth.ts": "Sends the sign-in code only: authentication, not a consent purpose.",
  "src/server/community-email-sender.ts": "Community notification adapter for opted-in members and explicitly allowed staging recipients.",
  "src/server/newsletter-campaigns/ses-adapter.ts": "Newsletter worker checks subscription and suppression before submission; the transport only accepts allowed staging recipients.",
  "src/server/newsletter-campaigns/staging-self-test.ts": "Owner-only staging self-test to the owner's own verified allowlisted email address; transport refuses non-allowlisted recipients and production.",
  "scripts/ses-staging-test.ts": "Explicit operator request for one allowed staging test recipient.",
  "src/server/community-email.ts": "Member-preference community notification worker (fixed templates); preference and eligibility are re-checked at claim in SQL.",
  "scripts/send-community-email.ts": "Operator script for the same worker, local test mailbox only.",
  "src/server/booking-email.ts": "Service mails about a meeting the person booked themselves; booking gives and needs no consent, and real delivery is off.",
  "src/server/booking/public.ts": "Sends only the code that confirms the address a person typed to book; it goes through booking-email, whose real delivery is off.",
  "src/server/booking/send.ts": "Service mails about a booked meeting, to the person who booked and the team member met; they go through booking-email, whose real delivery is off.",
  "src/server/team-invitation-email.ts": "The invitation to join a ministry's own team, sent to the address an admin typed; not outreach, and real delivery is off.",
  "src/server/access.ts": "Hands the team invitation to its adapter; real delivery is a constant off switch.",
  "src/server/connect-invitation-email.ts": "Provider adapter for the fixed Connect invitation; connect_invitation_eligible re-checks account_communications at dispatch.",
};
const specifiers = (source: string) => [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)["']([^"']+)["']/gm)].map((match) => match[1]);
const basename = (specifier: string) => specifier.replace(/\/+$/, "").split("/").pop() ?? "";
export function importsSender(source: string): boolean {
  return specifiers(source).some((specifier) => SENDER_PROVIDER_PACKAGES.includes(specifier) || SENDER_PROVIDER_PACKAGES.some((pkg) => specifier.startsWith(`${pkg}/`))
    || (specifier.startsWith(".") || specifier.startsWith("@/")) && SENDER_ENTRY_MODULES.includes(basename(specifier)));
}
export function referencesConsentGate(source: string): boolean {
  return specifiers(source).some((specifier) => basename(specifier) === "consent-gate") && /\bmayContact\s*\(/.test(source);
}
export function inspectSender(source: string, file: string): Violation[] {
  if (file.endsWith("consent-gate.ts") || !importsSender(source) || referencesConsentGate(source) || file in CONSENT_GATE_EXEMPTIONS) return [];
  return [{ rule: "consent-gate", line: 1, text: "A module that imports a sender or provider must call mayContact from the consent gate (or be a documented exemption)" }];
}
export function sourceFiles(directory = "src"): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(file) : /\.(?:tsx?|css)$/.test(file) ? [file] : [];
  });
}
export function checkSources() {
  const own = sourceFiles().flatMap((file) => inspectSource(readFileSync(file, "utf8"), file).map((error) => ({ file, ...error })));
  return [...own, ...checkSenders()];
}
/** The consent-gate rule over application source and operator scripts. */
export function checkSenders() {
  return [...sourceFiles("src"), ...sourceFiles("scripts")].flatMap((file) => inspectSender(readFileSync(file, "utf8"), file).map((error) => ({ file, ...error })));
}

// ---- Social provider boundary (src/server/social). Added with the integration layer; independent of the guards above. ----
// Nothing outside the vendor adapter may import it, name the vendor host, or use a vendor HTTP client; the hard-disable constants must stay
// false and may not become environment toggles; sending entry points live only in the port and the two adapters.
const SOCIAL_ADAPTER = "src/server/social/zernio-adapter.ts";
const SOCIAL_REGISTRY = "src/server/social/registry.ts";
const SOCIAL_SEND_HOMES = [SOCIAL_ADAPTER, "src/server/social/port.ts", "src/server/social/fake-provider.ts"];
export type BoundaryViolation = { file: string; rule: string };
export function inspectSocialBoundary(file: string, source: string): BoundaryViolation[] {
  const found: BoundaryViolation[] = [];
  const add = (rule: string) => found.push({ file, rule });
  const norm = file.replaceAll("\\", "/");
  const inSocial = norm.startsWith("src/server/social/");
  const officeWire = norm === "src/server/office-provider/zernio-adapter.ts";
  const officeWireRegistry = norm === "src/server/office-provider/registry.ts";
  const officeAdapter = /^src\/server\/(?:mail|calendar|files-provider)\/zernio-adapter\.ts$/.test(norm);
  const officeRegistry = /^src\/server\/(?:mail|calendar|files-provider)\/registry\.ts$/.test(norm);
  const inOffice = /^src\/server\/(?:mail|calendar|files-provider|office-provider)\//.test(norm);
  if (norm !== SOCIAL_ADAPTER && !officeAdapter && !officeWire) {
    if (/zernio\.com/i.test(source)) add("vendor host outside the adapter");
    if (specifiers(source).some(s => /^(?:@zernio\/|@getlatedev\/|late-sdk(?:\/|$)|zernio(?:\/|$)|googleapis(?:\/|$)|@microsoft\/microsoft-graph-client)/i.test(s))) add("vendor HTTP client import outside the adapter");
    if (/(?:from|import)\s*\(?\s*["'][^"']*zernio-adapter["']/.test(source) && norm !== SOCIAL_REGISTRY && !officeRegistry && !officeWireRegistry) add("adapter imported outside the registry");
  }
  if (!SOCIAL_SEND_HOMES.includes(norm) && /\b(?:sendMessage|replyToComment)\s*\(/.test(source)) add("sending entry point outside the port and adapters");
  if (!SOCIAL_SEND_HOMES.includes(norm) && !["src/server/social/inbox-reply-worker.ts","src/server/social/auto-dm-worker.ts"].includes(norm) && /\b(?:dispatchInboxReply|reconcileInboxReply)\s*\(/.test(source)) add("inbox sender used outside its worker");
  if (norm === "src/server/social/analytics-worker.ts" && !/export const SOCIAL_ANALYTICS_REFRESH_ENABLED = false;/.test(source)) add("SOCIAL_ANALYTICS_REFRESH_ENABLED must be the literal constant false");
  if (norm === "src/server/social/auto-dm-worker.ts" && !/export const SOCIAL_AUTO_DM_SENDER_ENABLED = false;/.test(source)) add("SOCIAL_AUTO_DM_SENDER_ENABLED must be the literal constant false");
  if (norm === "src/server/social/inbox-reply.ts" && !/export const SOCIAL_HUMAN_REPLY_ENABLED = false;/.test(source)) add("SOCIAL_HUMAN_REPLY_ENABLED must be the literal constant false");
  if (norm.startsWith("src/app/") && specifiers(source).some(s => /inbox-reply-worker(?:\.ts)?$/.test(s))) add("inbox worker imported by app");
  if (!SOCIAL_SEND_HOMES.includes(norm) && norm !== SOCIAL_REGISTRY && /\bgetSocialSender\b/.test(source)) add("sender accessor used outside the registry");
  if (inSocial || inOffice) {
    if (/process\.env/.test(source)) add("environment read inside the social layer (kill switches are constants)");
    if (norm !== SOCIAL_ADAPTER && !officeWire && /\bfetch\s*\(|globalThis\.fetch|\bXMLHttpRequest\b|node:https?\b/.test(source)) add("network call inside the social layer outside the adapter");
  }
  if (officeWire && !/export const OFFICE_LIVE_NETWORK = false;/.test(source)) add("OFFICE_LIVE_NETWORK must stay literal false");
  if (officeWireRegistry && /\b(?:fetch|transport)\b/.test(source)) add("office registry cannot inject transport");
  if (norm === "src/server/office-gate.ts" || /\/office\/route\.ts$/.test(norm)) {
    if (/\bfetch\s*\(|globalThis\.fetch|\bXMLHttpRequest\b|node:https?\b/.test(source)) add("Office gate and routes cannot make provider network calls");
    if (/\b(?:testDelivery|simulateDelivery|liveOfficeDeps)\b/.test(source)) add("Office routes cannot use a sender or live registry");
  }
  if (officeAdapter && !/export const ZERNIO_LIVE_NETWORK = false;/.test(source)) add("office adapter must remain disabled");
  if (officeRegistry && !/export const INTEGRATION_ENABLED = false;/.test(source)) add("office registry must remain disabled");
  if (officeRegistry && /\bfetch\b/.test(source)) add("office registry cannot inject transport");
  if (norm === "src/server/office-provider/connections.ts") {
    for (const flag of ["OFFICE_INTEGRATION_ENABLED", "OFFICE_MAIL_SEND_ENABLED", "OFFICE_CALENDAR_WRITE_ENABLED"]) {
      if (!source.includes(`export const ${flag} = false;`)) add(`${flag} must stay literal false`);
    }
  }
  if (norm === SOCIAL_ADAPTER && !/export const ZERNIO_LIVE_NETWORK = false;/.test(source)) add("ZERNIO_LIVE_NETWORK must be the literal constant false");
  if (norm === SOCIAL_REGISTRY && !/export const SOCIAL_INTEGRATION_ENABLED = false;/.test(source)) add("SOCIAL_INTEGRATION_ENABLED must be the literal constant false");
  if (norm === SOCIAL_REGISTRY && /\bfetch\b/.test(source)) add("the registry must not inject a fetch");
  return found;
}
// Operator scripts are held to the same boundary (this file is exempt: it names the patterns it forbids).
export function checkSocialBoundary(directories: string[] = ["src", "scripts"]): BoundaryViolation[] {
  const violations = directories.flatMap((directory) => sourceFiles(directory)).filter((file) => /\.tsx?$/.test(file) && file.replaceAll("\\", "/") !== "scripts/source-guards.ts")
    .flatMap((file) => inspectSocialBoundary(file, readFileSync(file, "utf8")));
  return [...violations, ...inspectProviderCopy(JSON.parse(readFileSync("messages/en.json", "utf8")))];
}

// Newsletter uses its own provider port and a transport-free adapter.
export function checkNewsletterBoundary(): BoundaryViolation[] {
  const adapter = "src/server/newsletter-campaigns/ses-adapter.ts";
  const vendor = /\b(?:plunk|amazon ses|aws ses|sesAdapter)\b/i;
  const source = [...sourceFiles("src"), ...sourceFiles("scripts"), ...sourceFiles("messages")];
  return source.filter(file => /\.(?:tsx?|json)$/.test(file)).flatMap(file => {
    const text = readFileSync(file, "utf8");
    const found: BoundaryViolation[] = [];
    const add = (rule: string) => found.push({ file, rule });
    if (file !== adapter && vendor.test(text) && file !== "scripts/source-guards.ts") add("newsletter vendor name outside the adapter");
    if (file === adapter && !/export const LIVE_NEWSLETTER_ENABLED = false;/.test(text)) {
      add("newsletter live switch must remain literally false");
    }
    if ((file.includes("newsletter-campaigns/") || file === "scripts/run-newsletter-worker.ts") &&
        /\bfetch\s*\(|globalThis\.fetch|node:https?\b|\bXMLHttpRequest\b|["']resend["']/.test(text)) {
      add("newsletter sends must stay transport-free");
    }
    return found;
  });
}

// ---- Toast library boundary: only the Harvest adapter and helper may import `sonner` (kinds, copy and actions stay uniform). ----
const SONNER_HOMES = ["src/lib/toast.ts", "src/components/ui/sonner.tsx"];
export function inspectSonnerBoundary(file: string, source: string): BoundaryViolation[] {
  const norm = file.replaceAll("\\", "/");
  if (SONNER_HOMES.includes(norm)) return [];
  return specifiers(source).some((specifier) => specifier === "sonner" || specifier.startsWith("sonner/")) ? [{ file, rule: "sonner may only be imported by src/lib/toast.ts and src/components/ui/sonner.tsx" }] : [];
}
export function checkSonnerBoundary(directories: string[] = ["src", "scripts"]): BoundaryViolation[] {
  return directories.flatMap((directory) => sourceFiles(directory)).filter((file) => /\.tsx?$/.test(file) && file.replaceAll("\\", "/") !== "scripts/source-guards.ts")
    .flatMap((file) => inspectSonnerBoundary(file, readFileSync(file, "utf8")));
}

// ---- Harvest staff screens stay with Harvest staff. The build check (check-build-hygiene.mjs) sees the built pages; this sees an import that
// the bundler would fold into an ordinary page's own file, where no build manifest names it.
const STAFF_FILE = /^src\/(?:components\/platform\/|components\/(?:.*\/)?staff-[a-z0-9-]+\.tsx$|app\/platform\/|server\/)/;
export function inspectStaffBoundary(file: string, source: string): BoundaryViolation[] {
  const norm = file.replaceAll("\\", "/");
  if (STAFF_FILE.test(norm)) return [];
  const code = source.replace(/^\s*import type [^;]+;/gm, "");
  const staff = specifiers(code).some((specifier) => /(?:^@\/|\/)components\/platform\//.test(specifier) || /(?:^@\/|\/)components\/(?:.*\/)?staff-[a-z0-9-]+(?:\.tsx?)?$/.test(specifier)
    || norm.startsWith("src/components/") && /^\.\.?\/(?:.*\/)?(?:platform\/|staff-[a-z0-9-]+(?:\.tsx?)?$)/.test(specifier));
  return staff ? [{ file, rule: "Harvest staff screens may only be imported by staff screens (src/app/platform, components/platform, staff-*.tsx)" }] : [];
}
export function checkStaffBoundary(): BoundaryViolation[] {
  return sourceFiles("src").filter((file) => /\.tsx?$/.test(file)).flatMap((file) => inspectStaffBoundary(file, readFileSync(file, "utf8")));
}

// ---- Browser specs take `test` from tests/e2e/helpers/test.ts, which waits for streamed pages and fails on a missing message. ----
export function inspectSpecImports(file: string, source: string): BoundaryViolation[] {
  const taken = [...source.matchAll(/^import\s+(?!type\b)([^;]*?)\s+from\s+["']@playwright\/test["']/gm)].some(([, clause]) =>
    !clause!.startsWith("{") || clause!.replace(/[{}]/g, "").split(",").some((name) => name.trim().split(/\s+/)[0] === "test"));
  return taken ? [{ file, rule: "browser specs import `test` from ./helpers/test, not from @playwright/test (types may come from there)" }] : [];
}
export function checkSpecImports(): BoundaryViolation[] {
  return sourceFiles("tests/e2e").filter((file) => file.endsWith(".spec.ts")).flatMap((file) => inspectSpecImports(file, readFileSync(file, "utf8")));
}

/** Catalogue keys may name internal providers; displayed leaf values must remain neutral. */
export function inspectProviderCopy(value: unknown): BoundaryViolation[] {
  if (typeof value === "string") return /\b(?:zernio|gmail|outlook|onedrive|google drive|microsoft)\b/i.test(value) ? [{ file: "messages/en.json", rule: "vendor name in user-facing copy" }] : [];
  return value && typeof value === "object" ? Object.values(value).flatMap(inspectProviderCopy) : [];
}

// The QA signer is a build alias, and only the gate reads QA environment flags and secrets.
export function inspectQaBoundary(file: string, source: string): BoundaryViolation[] {
  const normal = file.replaceAll("\\", "/");
  const found: BoundaryViolation[] = [];
  const add = (rule: string) => found.push({ file, rule });
  if (normal.startsWith("tests/") || normal === "scripts/source-guards.ts") return found;
  const flag = /\bHARVEST_QA_SIGN_IN\b/;
  const previewToken = /\bQA_PREVIEW_TOKEN\b/;
  if (normal === ".env.example" || normal.startsWith(".github/workflows/") || normal.startsWith("cloudflare/")) {
    if (previewToken.test(source)) add("QA preview token is set only on a preview Worker, never in CI, config or .env.example");
    if (/\bQA_SIGN_IN_SECRET\b/.test(source)) add("QA signing key is scoped to the auth deployment");
    if (/(?:^|[\s{,])["']?HARVEST_QA_SIGN_IN["']?\s*[:=]/m.test(source)) add("QA sign-in flag cannot be set in CI or .env.example");
    return found;
  }
  if (normal !== "src/server/qa-sign-in-gate.ts" && (flag.test(source) || /\bQA_SIGN_IN_(?:HELPER_)?SECRET\b/.test(source))) {
    add("QA sign-in flags and secrets are read only in the gate");
  }
  if (normal !== "src/app/api/qa/otp/route.ts" && /\/api\/qa\/otp\b/.test(source)) add("QA helper route referenced outside its boundary");
  if (!["src/server/qa-preview-gate.ts", "src/server/worker-settings.ts", "scripts/e2e-server.ts"].includes(normal) && previewToken.test(source)) {
    add("QA preview token is read only in the preview gate");
  }
  if (/\/api\/qa\/sign-in\b/.test(source)) add("QA sign-in shortcut referenced outside its boundary");
  if (!["src/server/auth-otp-hooks.ts", "src/server/qa-shortcut.ts"].includes(normal) && /\bqa-shortcut-scope\b/.test(source)) {
    add("QA shortcut scope is entered only by the shortcut and read only by the standard OTP hooks");
  }
  if (normal !== "next.config.ts" && /\bauth-otp-hooks-preview\b/.test(source)) add("QA OTP implementation must be loaded through the build alias");
  return found;
}

export function checkQaBoundary() {
  const configs = [".env.example", "next.config.ts", "package.json", ...[".github/workflows", "cloudflare"].flatMap((directory) =>
    readdirSync(directory).filter((file) => /\.(?:ya?ml|json|mjs)$/.test(file)).map((file) => join(directory, file)))];
  return [...sourceFiles("src"), ...sourceFiles("scripts"), ...configs]
    .flatMap((file) => inspectQaBoundary(file, readFileSync(file, "utf8")));
}

export function inspectCrmFormsBoundary(file: string, source: string): BoundaryViolation[] {
  const mode = "src/server/crm-form-mode.ts";
  const handler = "src/server/crm-form-http.ts";
  const publication = "src/server/crm-form-publication.ts";
  const rule = (rule: string) => [{ file, rule }];
  if (file === mode && (!/^export const CRM_FORMS_PRODUCTION_ENABLED = false;$/m.test(source)
    || !source.includes('!CRM_FORMS_PRODUCTION_ENABLED && [env.NODE_ENV, env.VERCEL_ENV, env.HARVEST_ENV].includes("production")'))) {
    return rule("Hosted CRM forms must stay hard-disabled in production");
  }
  if (file === handler && !/const key = syntheticCrmFormsKey\(\);\s*if \(!key\) return unavailable\(\);/.test(source)) {
    return rule("Hosted CRM forms must return 404 before touching the database when disabled");
  }
  if (file === publication && !/if \(!syntheticCrmFormsKey\(\)\) throw new AccessError\(404, [^\n]+\);\s*await lockCrmForm\(/.test(source)) {
    return rule("Hosted CRM form transitions must check synthetic mode before locking the form");
  }
  if (file === "src/app/api/f/[slug]/media/[kind]/route.ts") {
    if (!/return respondToCrmFormMedia\(request, context\);/.test(source)) {
      return rule("Hosted CRM forms must enter through the gated Node handler");
    }
    return [];
  }
  if (file.startsWith("src/app/api/f/") && !/return respondToCrmForm\(request, context, (?:true|false)\);/.test(source)) {
    return rule("Hosted CRM forms must enter through the gated Node handler");
  }
  return [];
}

export function checkCrmFormsBoundary() {
  return ["src/server/crm-form-mode.ts", "src/server/crm-form-http.ts", "src/server/crm-form-publication.ts", ...sourceFiles("src/app/api/f")]
    .flatMap(file => inspectCrmFormsBoundary(file, readFileSync(file, "utf8")));
}

// CF-04 entry points and each registered job ship source-disabled.
export function checkWorkerJobsBoundary(): BoundaryViolation[] {
  const registry = "src/worker/jobs/dispatch.ts";
  const entry = "src/worker/background.ts";
  const source = readFileSync(registry, "utf8");
  const handler = readFileSync(entry, "utf8");
  const gates = ["WORKER_CRON_ENABLED", "WORKER_QUEUE_ENABLED"];
  const found: BoundaryViolation[] = [];
  const entries = /^export const jobRegistry = \{\n([\s\S]+?)\n\} as const;$/m.exec(source)?.[1].split("\n");
  for (const line of entries ?? []) {
    const gate = /^  \w+: \{ cron: "[^"]+", role: "harvest_worker", enabled: ([A-Z_]+) \},$/.exec(line)?.[1];
    if (gate) gates.push(gate);
    else found.push({ file: registry, rule: "Every Worker job must declare its schedule, worker role and hard-off gate" });
  }
  if (!entries) found.push({ file: registry, rule: "Worker job registry is missing" });
  for (const gate of gates) {
    if (!source.includes(`export const ${gate} = false;`)) {
      found.push({ file: registry, rule: `Worker gate ${gate} must be literally false` });
    }
  }
  for (const [method, gate] of [["scheduled", "WORKER_CRON_ENABLED"], ["queue", "WORKER_QUEUE_ENABLED"]]) {
    if (!new RegExp(`async ${method}[^\\n]*\\{\\s*if \\(!${gate}\\) return;`).test(handler)) {
      found.push({ file: entry, rule: `Worker ${method} must begin with its hard-off guard` });
    }
  }
  return found;
}
